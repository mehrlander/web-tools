// pages/shortcut-errand.html, the form a person fills step by step: the answers
// and the screenshots outlive a reload, a result already filed is never written
// over, and a refused submit is said beside its button.
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit, makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/shortcut-errand.html' });
window.scrollTo = () => {};
const STORE = 'mehrlander/web-tools-private@background:errands/', RESULT = STORE + 'results/e1.json';
const REQUEST = { id: 'e1', title: 'Try it', steps: [{ id: 's1', title: 'First', action: '' }, { id: 's2', title: 'Second', action: '' }] };
const store = (files = {}) => fakeGH({ files: { [STORE + 'requests/e1.json']: REQUEST, ...files } });
const SHOT = 'data:image/png;base64,' + Buffer.alloc(3e6, 7).toString('base64');
async function open(gh) {
  const p = await openPage(window, 'shortcut-errand.html', { gh, search: '?errand=e1', needs: ['kits/repo-address.js', 'kits/errands.js'],
    loads: { 'kits/persistence.js': () => { loadKit('persistence', { window }); } } });
  await until(() => !p.data().loading, 'the errand');
  return p;
}
const fresh = async () => { window.localStorage.clear(); await window.persistence?.clearStore('web-tools-errand-shots.shots.x'); };
const shots = async () => (await window.persistence.entries('web-tools-errand-shots.shots.x')).length;

test('the words and a screenshot too large for the first store are there after a reload, and go once submitted', async () => {
  await fresh();
  const gh = store();
  let d = (await open(gh)).data();
  d.mark('matched', 'yes'); d.mark('observed', 'It worked');
  d.mark('screenshot', SHOT);
  await until(async () => await shots() === 1, 'the screenshot to be kept');
  d = (await open(gh)).data();
  assert.deepEqual([d.answers.s1.observed, d.answers.s1.screenshot === SHOT], ['It worked', true]);
  await d.submit();
  assert.deepEqual([d.failed, d.sent, gh.writes.at(-1).value.data.steps[0].observed], ['', true, 'It worked']);
  await until(async () => await shots() === 0, 'the screenshot to go');
  assert.equal(window.localStorage.getItem('shortcut-errand:e1'), null);
});

test('a result already filed is not written over, whether or not it could be read at first', async () => {
  await fresh();
  const gh = store({ [RESULT]: 503 }), p = await open(gh), d = p.data();
  await p.says('Whether this errand has a result could not be read');
  d.mark('matched', 'yes'); d.mark('screenshot', 'data:image/png;base64,AAAA');
  gh.files[RESULT] = { answered: true, closedAt: '2026-12-01', verdict: { text: 'theirs' } };
  await d.submit();
  await p.says('Not submitted: this errand has a result already.');
  assert.deepEqual([gh.writes, d.sent, d.answers.s1.matched], [[], false, 'yes']);
  // One that lands between the first look and the save.
  const late = store(), q = (await open(late)).data();
  let looks = 0;
  late.answers['contents/errands/results/e1.json'] = () => { if (looks++) return { content: Buffer.from('{"verdict":{"text":"theirs"}}').toString('base64'), encoding: 'base64', sha: 'x', size: 5 }; return 404; };
  q.mark('matched', 'yes');
  await q.submit();
  assert.match(q.failed, /has a result already/);
  assert.ok(!late.writes.some((w) => /results/.test(w.path)));
});

test('a commit that lands during the save does not stop it, and a refusal is said beside the button', async () => {
  await fresh();
  const gh = store(), p = await open(gh), d = p.data();
  d.mark('matched', 'no');
  gh.answers['PUT contents/**'] = 403;
  await d.submit();
  await until(() => p.visible('footer [role="alert"]')[0]?.textContent.startsWith('Not submitted: '), 'the refusal in the foot');
  let tries = 0;
  gh.answers['PUT contents/**'] = () => { if (!tries++) return 409; };
  await d.submit();
  assert.deepEqual([d.sent, d.failed, gh.writes.length], [true, '', 1]);
});

test('a step\'s button names the shortcut it runs or the site it opens', async () => {
  await fresh();
  const d = (await open(store())).data();
  assert.deepEqual(['shortcuts://run-shortcut?name=Dump%20Named&input=text', 'shortcuts://', 'shortcuts://import-shortcut?name=X&url=u', 'https://github.com/a/b', 'odd'].map((u) => d.actionLabel(u)),
    ['Run Dump Named', 'Run shortcut', 'Run shortcut', 'Open github.com', 'Open page']);
});

test('a picture stays with the step it was picked on', async () => {
  await fresh();
  const d = (await open(store())).data();
  d.readImage(new window.File([new Uint8Array(1000)], 'a.png', { type: 'image/png' }));
  d.go(1);
  await until(() => Object.values(d.answers).some((a) => a.screenshot), 'the picture');
  assert.deepEqual([!!d.answers.s1?.screenshot, !!d.answers.s2?.screenshot], [true, false]);
  await tick();
});
