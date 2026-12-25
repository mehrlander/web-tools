// The hide list: estate members kept off the dashboard, declared in the
// private registry's OWN manifest (`hidden`) rather than in the repo they
// name. Every other manifest key describes its repo, so this one is the
// exception the estate's "membership is a repo property" rule has to survive,
// and these are the claims that keep it from becoming a second membership
// list: a hidden repo loses its sidebar row and its promoted app views, keeps
// its config in the map (so the menu can offer it back), never has its own
// config written, and comes back by one toggle.
//
// The override is the other half. A write lands in the registry at once and
// reaches the config cache only when the crawl next runs, so a reload in that
// window must not resurrect what was just hidden.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

const REGISTRY = 'mehrlander/web-tools-private';
const MANIFEST = REGISTRY + ':.web-tools.json';

const CACHE = () => ({
  repos: {
    'me/home': { config: { estate: true, icon: 'ph-house', group: 'core', order: 1 } },
    'me/fun': {
      config: {
        estate: true, icon: 'ph-plant', group: 'play', order: 5,
        pages: [{ path: 'a.html', appView: true, viewLabel: 'Toy' }],
      },
    },
    [REGISTRY]: { config: { estate: true, icon: 'ph-shield-check', hidden: [] } },
  },
});

// The hide path reads two files, the config cache and the registry's own
// manifest, and saves the second.
function hiddenShell(hidden = []) {
  const cache = CACHE(), manifest = { ...cache.repos[REGISTRY].config, hidden: [...hidden] };
  cache.repos[REGISTRY].config = manifest;
  const gh = fakeGH({
    files: { [REGISTRY + ':state/configs.json']: cache, [MANIFEST]: manifest },
    answers: { '/user/repos': Object.keys(cache.repos).map((full_name) => ({ full_name, private: true })) },
  });
  const { shell, win, toasts } = makeShell();
  win.TOKEN = 'tok';
  win.GH = gh.GH;
  return { shell, win, gh, toasts, cache, manifest };
}

test('a hidden repo leaves the sidebar index and takes its app views with it', async () => {
  const { shell } = hiddenShell(['me/fun']);
  await shell.loadEstateSidebar();
  assert.deepEqual(shell.estateRepos.map(r => r.repo).sort(), ['me/home', REGISTRY]);
  assert.deepEqual(shell.appViews, [], 'a hidden repo promotes nothing');
  assert.deepEqual(shell.estateHidden, ['me/fun']);
  assert.equal(shell.isRepoHidden('me/fun'), true);
});

test('an unhidden estate keeps every member and every promoted view', async () => {
  const { shell } = hiddenShell([]);
  await shell.loadEstateSidebar();
  assert.deepEqual(shell.estateRepos.map(r => r.repo).sort(), ['me/fun', 'me/home', REGISTRY]);
  assert.deepEqual(shell.appViews.map(v => v.label), ['Toy']);
});

test('a hidden repo keeps its config, so the menu can offer it back', async () => {
  const { shell } = hiddenShell(['me/fun']);
  await shell.loadEstateSidebar();
  assert.equal(shell.estateConfigs['me/fun']?.estate, true);
  shell.menuRepo = 'me/fun';
  const row = shell.repoActionItems.find(r => r.key === 'hide');
  assert.ok(row, 'the actions menu carries the row for a hidden repo');
  assert.equal(row.label, 'Show on the estate');
  shell.menuRepo = 'me/home';
  assert.equal(shell.repoActionItems.find(r => r.key === 'hide').label, 'Hide from the estate');
});

test('a repo that is neither a member nor hidden gets no hide row', async () => {
  const { shell } = hiddenShell([]);
  await shell.loadEstateSidebar();
  shell.menuRepo = 'me/stranger';
  assert.equal(shell.repoActionItems.some(r => r.key === 'hide'), false);
});

test('hiding writes the REGISTRY manifest and nothing else', async () => {
  const { shell, gh } = hiddenShell([]);
  await shell.loadEstateSidebar();
  await shell.toggleRepoHidden('me/fun');
  assert.deepEqual(gh.writes.map(w => [w.repo, w.path]), [[REGISTRY, '.web-tools.json']]);
  assert.deepEqual(gh.writes[0].value.hidden, ['me/fun']);
  assert.equal(gh.writes[0].value.estate, true, 'the registry keeps its own fields');
  assert.equal(shell.isRepoHidden('me/fun'), true);
  assert.deepEqual(shell.estateRepos.map(r => r.repo).sort(), ['me/home', REGISTRY]);
});

test('showing again drops the key rather than writing an empty list', async () => {
  const { shell, gh } = hiddenShell(['me/fun']);
  await shell.loadEstateSidebar();
  await shell.toggleRepoHidden('me/fun');
  assert.equal('hidden' in gh.writes[0].value, false, 'hiding nothing reads as never mentioning it');
  assert.equal(shell.isRepoHidden('me/fun'), false);
});

test('the override survives a reload the config crawl has not caught up with', async () => {
  const { shell, cache } = hiddenShell([]);
  await shell.loadEstateSidebar();
  await shell.toggleRepoHidden('me/fun');
  // The cache still says nothing is hidden: the crawl has not run.
  assert.deepEqual(cache.repos[REGISTRY].config.hidden, []);
  await shell.loadEstateSidebar();
  assert.equal(shell.isRepoHidden('me/fun'), true, 'a just-hidden repo does not bounce back');
  // Once the crawl agrees, the override retires itself.
  cache.repos[REGISTRY].config.hidden = ['me/fun'];
  await shell.confirmCache('configs', { fresh: true });
  assert.equal(shell._hiddenOverride, null);
  assert.equal(shell.isRepoHidden('me/fun'), true);
});

test('a manifest saved elsewhere since it was read is not replaced', async () => {
  const { shell, gh, toasts, manifest } = hiddenShell([]);
  await shell.loadEstateSidebar();
  let reads = 0;
  gh.files[MANIFEST] = () => reads++ ? { ...manifest, order: 9 } : manifest;
  await shell.toggleRepoHidden('me/fun');
  assert.ok(reads > 1, 'a save was tried');
  assert.deepEqual(gh.writes, [], 'the other change stands');
  assert.equal(shell.isRepoHidden('me/fun'), false);
  assert.equal(toasts.length, 1, 'and the failure is shown');
});

test('a failed manifest read stops the toggle before any write, and says so', async () => {
  // Saving after a read that failed for any reason but a 404 would replace the
  // registry's whole manifest with a stub holding only the hide list; the
  // store's retry refetches the sha, so the stub would land.
  for (const [why, answer] of [
    ['a server error', 502],
    ['a network failure', 0],
    ['unparseable JSON', '{ "estate": true, '],
    ['a JSON array', '[]'],
  ]) {
    const { shell, gh, toasts } = hiddenShell([]);
    await shell.loadEstateSidebar();
    gh.files[MANIFEST] = answer;
    await shell.toggleRepoHidden('me/fun');
    assert.deepEqual(gh.writes, [], why + ': nothing was written');
    assert.equal(shell.isRepoHidden('me/fun'), false, why + ': the repo is not shown as hidden');
    assert.ok(toasts.some(t => /nothing was saved/.test(t.msg)), why + ': the failure is shown');
  }
});
