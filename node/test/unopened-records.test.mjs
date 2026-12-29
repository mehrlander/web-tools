// A page of one record whose read fails: the call, the inquiry and the research
// write-up each say so in the record's place, and hand the failure to the page's own
// record (gh-boot.js, __note), since the job their read runs in ends as done. An
// address that names nothing is no failure. session-brief-unread.test.mjs has the session.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const STORE = 'mehrlander/web-tools-private', AT = STORE + ':', gh = fakeGH();
const { window } = makeWindow({ html: '<html><body></body></html>' });
const notes = [], asked = [];
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} }, TitleTip: {}, marked: { parse: (t) => t }, DOMPurify: { sanitize: (h) => h },
  __note: (e, about) => notes.push(about.why), ghAuth: { resolve: () => 't', prompt: (why) => asked.push(why) },
  ResizeObserver: class { observe() {} disconnect() {} } });
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/guide-render.js', 'lib/kits/user-calls.js', 'lib/kits/call-answer.js', 'lib/kits/inquiry-records.js',
  'lib/alpineComponents/user-call-form.js', 'lib/alpineComponents/inquiry-brief.js', 'lib/alpineComponents/probe-record.js', 'lib/alpineComponents/compactions.js']);

for (const [name, props, file, why] of [
  ['userCallForm', { src: AT + 'user-calls/a1-pick.json' }, 'user-calls/a1-pick.json', 'The call is not shown'],
  ['inquiryBrief', { path: 'inquiries/a.md' }, 'inquiries/a.md', 'The inquiry record is not shown'],
  ['probeRecord', { src: AT + 'research/a/README.md' }, 'research/a/README.md', 'The write-up is not shown'],
]) test(name + ' says a failed read in its record\'s place, and records it', async () => {
  for (const status of [500, 404]) {
    notes.length = 0;
    for (const k of Object.keys(gh.files)) delete gh.files[k];
    gh.files[AT + file] = status;
    const m = await mount(window, name, { props });
    await until(() => m.data.err, 'the page to say that it did not open');
    assert.deepEqual(notes.filter((n) => n === why), status === 404 ? [] : [why], 'a ' + status);
    m.el.remove();
  }
});

test('Compactions on its own page offers the token it asks for, and in the app names the place', async () => {
  window.TOKEN = ''; window.ghAuth.resolve = () => '';
  const alone = await mount(window, 'compactions');
  await until(() => alone.data.error, 'what it needs');
  assert.doesNotMatch(alone.data.error, /Repos/, 'which is a place in the app');
  alone.el.querySelector('.alert button').click();
  assert.deepEqual(asked, [alone.data.error]);
  alone.el.remove();
  const inApp = await mount(window, 'compactions', { props: {} });
  await until(() => inApp.data.error, 'what it needs');
  assert.match(inApp.data.error, /add a token on Repos/);
  assert.equal(inApp.el.querySelector('.alert button').style.display, 'none');
});
