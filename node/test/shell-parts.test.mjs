// The shell keeps its parts in files of their own, opened as they are wanted
// (app/index.html, SHELL_PARTS; window.viewParts opens them).
//
// holdParts (part-facts.mjs) keeps the page's script the frame, the address and what a
// start needs, and keeps the parts reachable. The cases after it hold a shell with none
// of the files in: what opens each part, that it opens once, what a call that came
// before the file does, and what a file that does not load leaves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, runLib, startAlpine, until, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { holdParts } from './part-facts.mjs';
import { shellScript, SHELL_PARTS } from './shell.mjs';

const PARTS = SHELL_PARTS();
holdParts(test, { component: 'app/index.html', table: PARTS, theirs: /swipeDeck\.open|loadAsset|loadLib/,
  loads: ['kits/io.js', 'kits/recent-renders.js', 'kits/route-activity.js', 'kits/route-join.js', 'kits/stage-handoff.js'],
  kits: readdirSync(path.join(repoRoot, 'lib/kits')).filter((f) => /^shell-.*\.js$/.test(f)).map((f) => 'lib/kits/' + f) });

const { window } = makeWindow({ url: 'https://localhost/web-tools/app/' });
const HUB = 'mehrlander/web-tools', HOME = 'mehrlander/web-tools-private';
const gh = fakeGH({ files: { [HOME + ':state/configs.json']: { repos: { 'me/a': { config: { estate: true } } } } },
  answers: { '/user/repos**': [{ full_name: 'me/a', pushed_at: '2026-12-24T00:00:00Z' }] } });
window.GH = gh.GH;
const asked = [], said = [], noted = [], here = async (p) => { runLib(window, 'lib/' + p); };
let load = here;
window.gh = { load: (p) => { if (/shell-/.test(p)) asked.push(/shell-(\w+)/.exec(p)[1]); return load(p); } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/csv.js', 'lib/kits/url-params.js', 'lib/kits/repo-address.js', 'lib/kits/repo-mark.js',
  'lib/kits/search-groups.js', 'lib/kits/crawl-runs.js', 'lib/kits/repo-config-cache.js']);
Alpine.store('toast', (icon, text) => { said.push(text); });
Alpine.store('browser', { repo: HUB, ref: 'main', defaultRef: 'main', stage: [], config: null });
window.__note = (e, at) => noted.push(at.why);
const app = new window.Function(shellScript() + '\n;return app;')();
window.TOKEN = 't';
// A shell with no part's file in the window, and `loader` to bring one.
function shell(loader = here, set = {}) {
  for (const p of Object.values(PARTS)) delete window[p.ns];
  load = loader;
  asked.length = said.length = noted.length = 0;
  return window.__app = Alpine.reactive(Object.assign(app(), { $nextTick: Alpine.nextTick, $watch() {}, syncUrl() {}, ...set }));
}

test('the crawls are asked for by the first check, once, and answer it', async () => {
  const s = shell();
  assert.deepEqual(asked, []);
  s.confirmCache = async () => {};
  await Promise.all([s.checkCache('activity'), s.checkCache('sessions')]);
  assert.deepEqual(asked, ['crawls']);
  await s.checkCache('activity');
  assert.equal(asked.length, 1);
  assert.equal(s.cacheCheck.activity.failed, 'the check did not run', 'as the crawl says where its kits are not in');
});

test('a crawl whose file did not load is a check that failed, and the next one asks again', async () => {
  const s = shell(async () => { throw new Error('offline'); });
  await s.checkCache('configs');
  assert.deepEqual([said.length, noted, s.crawlChecking.configs], [1, ['The refresh of the stored copies did not load'], false]);
  assert.match(said[0], /did not load: offline/);
  assert.notEqual(s.cacheCheck.configs.failed, '', 'the pill says that nothing was confirmed');
  load = here;
  await s.checkCache('configs');
  assert.deepEqual(asked, ['crawls', 'crawls']);
});
