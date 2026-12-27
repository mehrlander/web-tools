// alpineComponents/estate.js — logic-level tests for the Repos view's Unfiled
// section: the account repos that are NOT on the estate.
//
// The estate already fetches the whole account list (one /user/repos call) to
// fill card metadata and then discards every repo that did not opt in. These
// rows show the remainder, split four ways so the decision has somewhere to
// land: undecided (Unfiled), a member's satellite, `conventions: 'optout'` in
// the repo's own config (Set aside), and `archived` on GitHub (Retired). The
// settled groups fold.
//
// What this suite holds:
//   • membership subtraction (a card is never also a row)
//   • the split, and that archived outranks a config read
//   • the optimistic move after a write, and that it retires itself once the
//     config cache agrees — the bug it prevents is a just-filed row bouncing
//     back to Unfiled for one pass, which reads as a failed write
//   • that both writes go to the REPO's own .web-tools.json, never a registry
//     list, since that is the invariant the whole membership model rests on
//   • that the GitHub route is a link out, never a call
//
// Driven over a fake GH; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, readerSees, startAlpine, tick, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

// The account as /user/repos answers it: every repo, member or not, with the
// `archived` flag that arrives free in the same payload.
let ACCOUNT = [];
const gh = fakeGH({ answers: {
  '/user/repos': () => ACCOUNT,
  '': { default_branch: 'main', description: '', private: true, pushed_at: '' },
} });
const MANIFEST = '.web-tools.json';
// Every .web-tools.json write: [repo, config].
const written = () => gh.writes.map(w => { assert.equal(w.path, MANIFEST); return [w.repo, w.value]; });

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="estate()"></div><div x-data="reposView()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.scrollTo = () => {};        // jsdom has none; adoptUnfiled guards, this keeps the log clean
window.__app = {
  REGISTRY_REPO: 'me/registry',
  DEFAULT_REPO: 'me/tools',
  quickLinks: [],
  hasToken: () => true,
  _authState: 'auth',
};

const Alpine = await startAlpine(window, [
  'lib/kits/repo-config.js',
  'lib/vanilla-bundle.js',
  'lib/alpine-bundle.js', ...STATE_FILES,
  'lib/kits/surface.js',
  ...ESTATE_FILES, 'lib/alpineComponents/repos-view.js', 'lib/alpineComponents/repo-folders.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
// The Repos grid is its own component, mounted inside the estate.
const repos = await until(() => Alpine.$data(window.document.querySelector('[x-data^="reposView"]')), 'the Repos pane mounts');
const plain_ = (v) => JSON.parse(JSON.stringify(v));
// Every toast the component raises, so a failure can be seen to be reported.
const TOASTS = [];
Alpine.store('toast', (icon, msg, cls) => { TOASTS.push({ icon, msg, cls }); });

// One member, and five that are not. Push dates descend in file order so the
// newest-first sort is visible rather than incidental.
const acctRow = (full_name, extra = {}) => ({
  full_name, description: '', private: false, language: '', default_branch: 'main',
  pushed_at: '2026-01-01T00:00:00Z', ...extra,
});
const ACCOUNT_FIXTURE = [
  acctRow('me/tools',   { pushed_at: '2026-08-01T00:00:00Z', description: 'the hub' }),
  acctRow('me/recent',  { pushed_at: '2026-07-01T00:00:00Z', language: 'JavaScript' }),
  acctRow('me/older',   { pushed_at: '2026-03-01T00:00:00Z', private: true }),
  acctRow('me/oldest',  { pushed_at: '2020-01-01T00:00:00Z' }),
  acctRow('me/retired', { pushed_at: '2026-05-01T00:00:00Z', archived: true }),
  acctRow('me/aside',   { pushed_at: '2026-06-01T00:00:00Z' }),
];
const CONFIG_MAP = {
  'me/tools': { estate: true, group: 'core', order: 0 },
  'me/aside': { conventions: 'optout' },
  'me/retired': null,
};

// The estate read again: each repository's own config, and the cached copy of them all.
const reload = async (map = CONFIG_MAP, account = ACCOUNT_FIXTURE) => {
  for (const k of Object.keys(gh.files)) delete gh.files[k];
  gh.files['state/configs.json'] = { repos: Object.fromEntries(Object.entries(map).map(([name, config]) => [name, { config }])) };
  for (const [name, config] of Object.entries(map)) if (config) gh.files[`${name}:${MANIFEST}`] = config;
  ACCOUNT = account;
  forgetFiles(window);
  await data.load();
  await repos.loadUnfiled({ ...map });
};
// The same with no row moved by an earlier case, and nothing written yet.
const loadWith = async (...a) => {
  for (const k of Object.keys(repos.unfiledMoved)) delete repos.unfiledMoved[k];
  gh.writes.length = 0;
  await reload(...a);
};
// [ [key, [repo, …]], … ] over the rendered groups.
const groups = () => plain_([...Map.groupBy(repos.unfiledList, (r) => repos.unfiledState(r))].map(([key, rows]) => [key, rows.map((r) => r.repo)]));

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('adding directly with no optional note writes the repository config', async () => {
  await loadWith();
  repos.openAdd('new group');
  repos.addName = 'me/new';
  await repos.addRepo();
  assert.deepEqual(written(),
    [['me/new', { estate: true, group: 'new group' }]]);
  assert.equal(repos.addOpen, false);
  assert.ok(!('addNote' in repos), 'the form leaves the name addNote to the Lists view, which has an action by it');
});

test('the optional note input writes a trimmed note without replacing the Lists action', async () => {
  gh.writes.length = 0;
  repos.openAdd();
  repos.addName = 'me/with-note';
  const input = window.document.querySelector('input[placeholder="note (optional)"]');
  input.value = '  Why this repository belongs.  ';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  await tick();
  await repos.addRepo();
  assert.deepEqual(written(),
    [['me/with-note', { estate: true, note: 'Why this repository belongs.' }]]);
  await tick();
  assert.equal(input.value, '', 'a successful add clears the optional note');
  assert.ok(!('addNote' in repos), 'typing in the note field makes no addNote either');
});

test('a failed repository add keeps the form and optional note available for retry', async () => {
  gh.writes.length = 0;
  repos.openAdd();
  repos.addName = 'me/retry';
  const input = window.document.querySelector('input[placeholder="note (optional)"]');
  input.value = 'Keep this draft';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  await tick();
  gh.answers['PUT **'] = 403;
  try {
    await repos.addRepo();
    await tick();
    assert.deepEqual(gh.writes, []);
    assert.equal(repos.addOpen, true);
    assert.equal(repos.addName, 'me/retry');
    assert.equal(input.value, 'Keep this draft');
    assert.equal(repos.adding, false);
  } finally {
    delete gh.answers['PUT **'];
    input.value = '';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    repos.addOpen = false;
  }
});

test('the three groups: undecided first, both settled groups after, empty ones dropped', async () => {
  await loadWith();
  assert.deepEqual(groups(), [
    ['open',    ['me/recent', 'me/older', 'me/oldest']],   // newest push first
    ['aside',   ['me/aside']],
    ['retired', ['me/retired']],
  ]);
});

test('a member holds a card, never also a row', async () => {
  await loadWith();
  assert.ok(data.entries.some(e => e.repo === 'me/tools'), 'the member has a card');
  assert.ok(!repos.unfiledRepos.some(r => r.repo === 'me/tools'), 'and is not in the rows');
});

test('Unfiled is one list in standing order, each row naming its standing', async () => {
  await loadWith();
  assert.deepEqual(plain_(repos.unfiledList.map(r => [r.repo, repos.standingOf(r).label])), [
    ['me/recent', 'Undecided'], ['me/older', 'Undecided'], ['me/oldest', 'Undecided'],
    ['me/aside', 'Set aside'], ['me/retired', 'Retired'],
  ]);
  assert.deepEqual(plain_(repos.paneTabs.map(t => [t.k, t.count])),
    [['members', repos.entries.length], ['unfiled', 5], ['hidden', repos.hiddenEntries.length]]);
});

test('archived outranks the config read: a repo can be both, and reads as Retired', async () => {
  await loadWith({ ...CONFIG_MAP, 'me/retired': { conventions: 'optout' } });
  const row = repos.unfiledRepos.find(r => r.repo === 'me/retired');
  assert.equal(repos.unfiledState(row), 'retired');
});

test('set aside writes conventions:optout to the REPO, and moves the row at once', async () => {
  await loadWith();
  const row = repos.unfiledRepos.find(r => r.repo === 'me/older');
  await repos.setAside(row);

  assert.deepEqual(written(), [['me/older', { conventions: 'optout' }]], 'one write, to the repo itself, not the registry');
  assert.match(gh.writes[0].message, /optout/);

  // Optimism: the row's standing changes before the config cache has heard
  // about it, and the row stays in the one list.
  assert.equal(repos.unfiledState(row), 'aside');
  assert.equal(repos.standingOf(row).label, 'Set aside');
  assert.ok(groups().find(([k]) => k === 'aside')[1].includes('me/older'));
});

test('set aside merges into an existing config rather than replacing it', async () => {
  await loadWith({ ...CONFIG_MAP, 'me/older': { note: 'keep me', icon: 'ph-star' } });
  await repos.setAside(repos.unfiledRepos.find(r => r.repo === 'me/older'));
  assert.deepEqual(gh.writes[0].value, { note: 'keep me', icon: 'ph-star', conventions: 'optout' });
});

test('a failed config read stops set aside before any write, and says so', async () => {
  // Saving after a read that failed for any reason but a 404 would replace the
  // repo's whole manifest with the patch alone; the store's retry refetches the
  // sha, so the stub would land.
  await loadWith({ ...CONFIG_MAP, 'me/older': { note: 'keep me', icon: 'ph-star' } });
  const row = repos.unfiledRepos.find(r => r.repo === 'me/older');
  TOASTS.length = 0;
  gh.files['me/older:' + MANIFEST] = 502;
  await repos.setAside(row);
  assert.deepEqual(gh.writes, [], 'nothing was written');
  assert.notEqual(repos.unfiledState(row), 'aside', 'the row did not move');
  assert.ok(TOASTS.some(t => /could not read \.web-tools\.json/.test(t.msg)), 'the failure is shown');
});

test('set aside saves strictly under the sha it read, and a missing config is created', async () => {
  await loadWith({ ...CONFIG_MAP, 'me/older': { note: 'keep me' } });
  // Another commit lands between the read and the save.
  let asked = 0;
  gh.files['me/older:' + MANIFEST] = () => asked++ ? { note: 'newer' } : { note: 'keep me' };
  await repos.setAside(repos.unfiledRepos.find(r => r.repo === 'me/older'));
  assert.equal(asked, 2, 'read once, and compared once at the save');
  assert.deepEqual(gh.writes, [], 'a newer commit fails the save instead of being replaced');

  await repos.setAside(repos.unfiledRepos.find(r => r.repo === 'me/recent'));
  assert.deepEqual(written(), [['me/recent', { conventions: 'optout' }]], 'a 404 is the one failed read that starts from an empty config');
});

test('the optimistic move survives the reload it triggers, then retires itself', async () => {
  await loadWith();
  await repos.setAside(repos.unfiledRepos.find(r => r.repo === 'me/older'));

  // Reload while the config cache is still behind: the row must NOT bounce back
  // to Unfiled, which would read as a failed write.
  await reload();
  assert.equal(repos.unfiledState(repos.unfiledRepos.find(r => r.repo === 'me/older')), 'aside');
  assert.equal(repos.unfiledMoved['me/older'], 'aside', 'the override is still carrying it');

  // Once the cache agrees, the override drops itself rather than lingering.
  await reload({ ...CONFIG_MAP, 'me/older': { conventions: 'optout' } });
  assert.equal(repos.unfiledState(repos.unfiledRepos.find(r => r.repo === 'me/older')), 'aside');
  assert.equal(repos.unfiledMoved['me/older'], undefined, 'and has handed off to the config');
});

test('the optimistic move survives a reload for a repo that already has a config, until it says optout', async () => {
  const prior = { ...CONFIG_MAP, 'me/older': { note: 'keep me' } };
  await loadWith(prior);
  const row = () => repos.unfiledRepos.find(r => r.repo === 'me/older');
  await repos.setAside(row());

  // The cache is still behind: the config exists but does not yet say optout.
  await reload(prior);
  assert.equal(repos.unfiledState(row()), 'aside');
  assert.equal(repos.unfiledMoved['me/older'], 'aside', 'a config without optout does not retire the override');
});

test('adopt prefills the one add form rather than writing a second way', async () => {
  await loadWith();
  repos.adoptUnfiled(repos.unfiledRepos.find(r => r.repo === 'me/recent'));
  assert.equal(repos.addOpen, true);
  assert.equal(repos.addName, 'me/recent');
  assert.ok(!('addNote' in repos), 'nor does adopting make an addNote');
  assert.deepEqual(gh.writes, [], 'adopt itself writes nothing; the form does');
});

test('adopting from a row clears it, and the clear retires itself too', async () => {
  await loadWith();
  repos.adoptUnfiled(repos.unfiledRepos.find(r => r.repo === 'me/recent'));
  await repos.addRepo();
  assert.deepEqual(written(), [['me/recent', { estate: true }]]);
  await reload();                                // cache still behind
  assert.ok(!groups().some(([, names]) => names.includes('me/recent')), 'the row is gone');
  await reload({ ...CONFIG_MAP, 'me/recent': { estate: true } });
  assert.equal(repos.unfiledMoved['me/recent'], undefined);
});

test('the GitHub route is a link out, not a call', async () => {
  await loadWith();
  repos.paneTab = 'unfiled';
  const link = (text) => [...window.document.querySelectorAll('a')].find(a => a.textContent.trim() === text)?.href;
  await until(() => link('Retire'), 'an Unfiled row');
  assert.deepEqual([link('Retire'), link('New repository on GitHub')],
    ['https://github.com/me/recent/settings', 'https://github.com/new']);
});

test('an account list that could not be read is no full estate', async () => {
  await loadWith(CONFIG_MAP, 403);
  repos.paneTab = 'unfiled';
  const pane = await until(() => window.document.querySelector('[data-repos-pane="unfiled"]'), 'the tab');
  await until(() => /could not be read \([^)]*403/.test(readerSees(pane)), 'the reason');
  assert.doesNotMatch(readerSees(pane), /Every account repository/);
  await loadWith();
  await until(() => !/could not be read/.test(readerSees(pane)), 'the next pass clears it');
  repos.paneTab = 'members';
});

test('signed out there is no account to ask about', async () => {
  window.__app.hasToken = () => false;
  forgetFiles(window);
  await data.load();
  assert.deepEqual(plain_(repos.unfiledRepos), []);
  assert.deepEqual(groups(), []);
  window.__app.hasToken = () => true;
});

// ── Satellites: a fourth state, and a settled one ────────────────────────────
// A repo off the estate whose name is a member's (or a member project's folder)
// plus "-" and a suffix, or that a member lists in `satellites`, belongs to
// that member. Its row folds under Satellites with the parent named, and
// offers no Adopt. The rule is the shell's own (satelliteClaims), lent here
// through window.__app as the app does.
import { makeShell } from './shell.mjs';

test('a satellite folds into Satellites, out of Unfiled, with its parent named and no Adopt', async () => {
  const { shell } = makeShell();
  window.__app.satelliteClaims = (c, n) => shell.satelliteClaims(c, n);
  try {
    // me/recent stays Unfiled: "recent" begins with the project folder's
    // name "re" but not with "re-", so its name says nothing.
    const accountWith = [...ACCOUNT_FIXTURE, acctRow('me/tools-scans', { pushed_at: '2026-04-01T00:00:00Z' }),
                         acctRow('me/re-pdfs', { pushed_at: '2026-04-02T00:00:00Z', archived: true })];
    await loadWith({ ...CONFIG_MAP,
      'me/tools': { estate: true, group: 'core', order: 0, satellites: ['me/older'],
                    projects: [{ path: 'projects/re', label: 'Re' }] },
      'me/tools-scans': null, 'me/re-pdfs': null,
    }, accountWith);
    assert.deepEqual(groups(), [
      ['open',       ['me/recent', 'me/oldest']],
      ['satellites', ['me/older', 'me/tools-scans', 'me/re-pdfs']],   // by parent label, then name: "tools", "tools", "tools › Re"
      ['aside',      ['me/aside']],
      ['retired',    ['me/retired']],
    ], 'a satellite outranks archived, since a store of fetched files may well be archived read-only');
    assert.deepEqual(plain_(repos.unfiledList.map(r => repos.standingOf(r).label)),
      ['Undecided', 'Undecided', 'Satellite', 'Satellite', 'Satellite', 'Set aside', 'Retired'],
      'one list, each row naming its standing');
    const row = (n) => repos.unfiledRepos.find(r => r.repo === n);
    assert.equal(repos.satelliteOf(row('me/older')), 'tools');
    assert.equal(repos.satelliteOf(row('me/re-pdfs')), 'tools › Re');

    // The badge opens the parent, or the project when the parent is one.
    const calls = [];
    const openRepo = repos.openRepo;
    repos.openRepo = (r) => calls.push(['repo', r]);
    window.__app.openProject = (r, p) => calls.push(['project', r, p.path]);
    repos.openSatelliteParent(row('me/tools-scans'));
    repos.openSatelliteParent(row('me/re-pdfs'));
    repos.openRepo = openRepo;
    assert.deepEqual(calls, [['repo', 'me/tools'], ['project', 'me/tools', 'projects/re']]);
  } finally {
    delete window.__app.satelliteClaims;
    delete window.__app.openProject;
  }
});

test('without the shell\'s rule there are no satellites, and the three states stand', async () => {
  await loadWith({ ...CONFIG_MAP, 'me/tools': { estate: true, satellites: ['me/older'] } });
  assert.deepEqual(groups().map(([k]) => k), ['open', 'aside', 'retired']);
});
