// pages/shortcut-edit.html, the proposed hand edits to a shortcut: a refusal is
// not "No proposed edits", nor "No recent export", one proposal that cannot be
// read hides no other, and a verdict lands on the proposal it is about. The page
// loads no library, so GitHub is its fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { fakeLayout, makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/shortcut-edit.html' });
fakeLayout(window);
window.scrollTo = () => {};
window.JSZip = JSZip;
window.AppCssProbe = { start() {} };
const plist = (...ids) => `<?xml version="1.0"?><plist version="1.0"><dict><key>WFWorkflowActions</key><array>${ids.map((i) => `<dict><key>WFWorkflowActionIdentifier</key><string>${i}</string></dict>`).join('')}</array></dict></plist>`;
const zip = (o) => { const z = new JSZip(); for (const [n, x] of Object.entries(o)) z.file(n + '.wflow', x); return z.generateAsync({ type: 'arraybuffer' }); };
const proposal = (name, created) => ({ name, created, why: 'w', before: '  1 text a\n', after: '  1 text a\n  2 text b\n', cards: '', base: ['a'], expect: ['a', 'b'] });
const API = 'https://api.github.com/repos/', LIST = API + 'mehrlander/shortcut-tools/contents/proposals?ref=main', RAW = 'https://raw.githubusercontent.com/mehrlander/shortcut-tools/main/proposals/';
const DIR = API + 'mehrlander/web-tools-private/contents/shortcuts/';
const both = plist('a', 'b');
// GitHub, by address: a status, a value sent as JSON, bytes, or a function.
async function github(over = {}) {
  const at = { [LIST]: [{ name: 'one.json' }, { name: 'two.json' }], [RAW + 'one.json']: proposal('one', '2026-12-02'), [RAW + 'two.json']: proposal('two', '2026-12-01'),
    [DIR + 'incoming']: 404, [DIR + 'dumps']: [{ name: '2.zip' }, { name: '1.zip' }],
    [DIR + 'dumps/2.zip']: await zip({ one: both }), [DIR + 'dumps/1.zip']: await zip({ two: plist('a') }), ...over };
  const asked = [];
  window.fetch = async (url, init) => {
    asked.push(url);
    let v = at[url]; if (typeof v === 'function') v = await v(init);
    const bytes = v instanceof ArrayBuffer;
    return { ok: typeof v !== 'number', status: typeof v === 'number' ? v : 200, headers: { get: () => bytes ? 'application/zip' : 'application/json' }, json: async () => { if (typeof v === 'number') throw new SyntaxError('not JSON'); return v; }, arrayBuffer: async () => v };
  };
  return { at, asked };
}
const open = async (o = {}) => {
  const p = await openPage(window, 'shortcut-edit.html', { gh: fakeGH(), ...o });
  await until(() => !p.data().loading, 'the proposals');
  return p;
};
const verdicts = (d) => Object.fromEntries([...d.proposals].map((x) => [x.body.name, x.status.label]));

test('each proposal is scored against the newest export that holds it, and each export is fetched once', async () => {
  const { asked } = await github(), d = (await open()).data();
  assert.deepEqual(verdicts(d), { one: 'applied', two: 'not yet' }, 'an incoming folder that is not there is an empty one');
  assert.deepEqual([asked.filter((u) => u === DIR + 'dumps').length, asked.filter((u) => /2\.zip$/.test(u)).length], [1, 1]);
  d.pick(d.proposals[0]);
  await d.check();
  assert.equal(asked.filter((u) => u === DIR + 'dumps').length, 2, 'Check again lists the exports again');
});

test('a list or exports GitHub refused say so', async () => {
  const hub = await github({ [LIST]: 403 }), p = await open();
  await p.says('The proposals could not be read: GitHub refused the read (403)');
  assert.ok(!p.shows('No proposed edits.'));
  hub.at[LIST] = [{ name: 'one.json' }]; hub.at[DIR + 'dumps'] = 401;
  await p.tap('Try again');
  await until(() => p.data().proposals[0]?.status.label === 'unchecked', 'the verdict');
  assert.match(p.data().proposals[0].status.detail, /could not be read: GitHub refused the token \(401\)/);
});

test('a saved token GitHub no longer takes still lists the public proposals', async () => {
  const rows = [{ name: 'one.json' }];
  await github({ [LIST]: (init) => init.headers.Authorization ? 401 : rows });
  assert.equal((await open()).data().proposals.length, 1);
});

test('a proposal that cannot be read is named and hides no other', async () => {
  await github({ [RAW + 'two.json']: 503 });
  const p = await open();
  await p.says('Could not be read: two.json (GitHub answered 503)');
  await p.says('one');
});

test('a check that answers after another proposal was opened stays with its own', async () => {
  const hub = await github(), d = (await open()).data();
  const [one, two] = d.proposals;
  let go; hub.at[DIR + 'dumps'] = () => new Promise((r) => { go = () => r([]); });
  d.pick(one);
  const checking = d.check();
  await until(() => go, 'the check to ask');
  d.pick(two);
  go(); await checking;
  assert.deepEqual([d.status.label, one.status.label], ['not yet', 'no export']);
});
