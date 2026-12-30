// pages/shortcut-log.html, what the phone reported: a file that failed to read
// once is asked for again and never drawn as an empty entry, and a failed look-up
// is not told as a fact about the shortcut. The rest of the page is
// shortcut-log-page.mjs's, in a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';
import JSZip from 'jszip';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/shortcut-log.html' });
window.ResizeObserver = class { observe() {} };
window.scrollTo = () => {};
window.JSZip = JSZip;
globalThis.DOMParser ??= window.DOMParser;
const LOG = 'mehrlander/web-tools-private:shortcuts/log/', TOOLS = 'mehrlander/shortcut-tools@';
const SHA = '3'.repeat(40), FOLD = 'f'.repeat(40), PARENT = 'e'.repeat(40);
const PASTE = '2026-12-20-101500', RUN = '2026-12-20-101000', DUMP = '2026-12-20-100000';
const plist = (n) => `<?xml version="1.0"?><plist version="1.0"><dict><key>WFWorkflowActions</key><array>${'<dict/>'.repeat(n)}</array></dict></plist>`;
const zipOf = (...names) => { const z = new JSZip(); for (const n of names) z.file(n + '.wflow', plist(2)); return z.generateAsync({ type: 'uint8array' }); };
const SKETCH = 'shortcuts/sketches/Show-Loop.txt', STORE = 'mehrlander/web-tools-private';
const store = async (files = {}) => fakeGH({
  files: {
    [LOG + PASTE + '.json']: JSON.stringify({ op: 'paste', name: 'Dump-Named', target: 'c4fd8aa', build: 'f18efdb', from: `https://raw.githubusercontent.com/mehrlander/shortcut-tools/${SHA}/packed/dump-named.json` }),
    [LOG + RUN + '.json']: 'I pledge allegiance',
    [LOG + DUMP + '.json']: JSON.stringify({ op: 'dump', name: 'Dump-Named', file: 'a.zip', names: '1', found: '1' }),
    [STORE + ':shortcuts/dumps/a-dump.zip']: await zipOf('Show-Loop'),
    [`${STORE}@${FOLD}:${SKETCH}`]: 'one\ntwo\n', [`${STORE}@${PARENT}:${SKETCH}`]: 'one\n',
    [TOOLS + 'main:plists/builds.json']: { 'Dump-Named': 'c4fd8aa' }, [TOOLS + SHA + ':plists/builds.json']: { 'Dump-Named': 'c4fd8aa' },
    ...files,
  },
  answers: { 'commits/*/pulls': [], 'commits': [{ sha: FOLD, parents: [{ sha: PARENT }] }] },
});
async function open(gh) {
  const p = await openPage(window, 'shortcut-log.html', { gh });
  await until(() => p.data().entries.length && !p.data().loading, 'the log');
  return p;
}
const entry = (p, stem) => p.data().entries.find((e) => e.stem === stem);

test('a log file that failed to read is named as unread, and is there once it can be read', async () => {
  const gh = await store({ [LOG + RUN + '.json']: 500 }), p = await open(gh);
  await p.says('Could not be read: ' + RUN);
  assert.equal(p.data().titleOf(entry(p, RUN)), 'Could not be read');
  assert.ok(p.notes.some((n) => n.why === `The log entry ${RUN} is left out`));
  gh.files[LOG + RUN + '.json'] = 'I pledge allegiance';
  await p.tap('Try again');
  await p.says('I pledge allegiance');
  assert.equal(p.data().left, null);
});

test('the mark of a current shortcut comes back after a look-up that failed, and a commit with no builds is asked once', async () => {
  const gh = await store({ [TOOLS + 'main:plists/builds.json']: 503 }), p = await open(gh), d = p.data();
  assert.equal(d.verdicts[PASTE], null);
  await p.says('Could not be read: the builds at main');
  gh.files[TOOLS + 'main:plists/builds.json'] = { 'Dump-Named': 'c4fd8aa' };
  gh.files[TOOLS + SHA + ':plists/builds.json'] = 404;
  await d.load(false, 'timer');
  assert.equal(d.verdicts[PASTE].state, 'current');
  const gone = await open(gh);
  await gone.data().load(false, 'timer');
  assert.equal(gh.reads.filter((r) => r === TOOLS + SHA + ':plists/builds.json').length, 2, 'once for each opening');
});

test('the poll keeps quiet while GitHub\'s limit is used up', async (t) => {
  const gh = await store(), turns = [], later = window.setInterval;
  window.setInterval = (fn, ms) => { if (ms === 60000) turns.push(fn); return 0; };
  t.after(() => { window.setInterval = later; delete window.__ghRateWait; });
  await open(gh);
  const n = gh.requests.length;
  window.__ghRateWait = () => 1000;
  turns[0](); await tick();
  assert.equal(gh.requests.length, n);
  window.__ghRateWait = () => 0;
  turns[0](); await tick();
  assert.ok(gh.requests.length > n);
});

test('a zip that did not open can be tried again, and a slow one does not fill another entry\'s list', async () => {
  const AT = STORE + ':shortcuts/dumps/a-dump.zip', gh = await store({ [AT]: 502 }), p = await open(gh), d = p.data();
  d.open(DUMP);
  await p.tap('Open the zip');
  await p.says('The zip could not be opened: GitHub had a fault of its own (502)');
  gh.files[AT] = await zipOf('Show-Loop');
  await p.tap('Open the zip');
  await p.says('Show-Loop');
  let go; const slow = await zipOf('In-A');
  gh.files[AT] = () => new Promise((r) => { go = () => r(slow); });
  gh.files[STORE + ':shortcuts/dumps/b-dump.zip'] = await zipOf('In-B');
  const dump = entry(p, DUMP), a = d.openZip(dump);
  await d.openZip({ ...dump, stem: 'b', fields: { file: 'b.zip' } });
  go(); await a;
  assert.deepEqual([...d.zip.list].map((s) => s.name), ['In-B']);
});

test('a listing that could not be read is not called new, nor unreadable to the fold', async () => {
  const BEFORE = `${STORE}@${PARENT}:${SKETCH}`, gh = await store({ [BEFORE]: 500 }), p = await open(gh), d = p.data();
  d.open(DUMP);
  await d.openZip(entry(p, DUMP));
  await d.openSketch(d.zip.list[0]);
  await p.says('The listing could not be read: GitHub had a fault of its own (500)');
  assert.deepEqual([d.zip.list[0].note, d.zip.list[0].lines.length], ['', 0]);
  gh.files[BEFORE] = 'one\n';
  await p.tap('Try again');
  await p.says('changed with this dump: +1 −0 lines');
  gh.files[BEFORE] = 404;
  await d.openZip(entry(p, DUMP));
  await d.openSketch(d.zip.list[0]);
  assert.equal(d.zip.list[0].note, 'new with this dump');
});

test('a copy the browser refused does not show a check', async () => {
  const p = await open(await store()), d = p.data();
  d.open(RUN);
  window.copy.text = async () => false;
  await p.tap('Copy the payload');
  await until(() => p.button('Not copied'), 'the refusal');
});
