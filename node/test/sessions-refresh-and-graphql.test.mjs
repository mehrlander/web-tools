// The Sessions pane's age pill and progress line while a refresh runs, the
// record branchesDatedSessions keeps of each query, and the State view's reading
// of those records. What a live query there draws, and how a refused one shows,
// are state-view-reads.test.mjs's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, runLib, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
Object.assign(window, { TOKEN: 'tok', GH: fakeGH({ answers: { '/user/repos': [] } }).GH, gh: { load: async () => {} } });
await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/branch-status.js', 'lib/kits/surface.js', 'lib/alpineComponents/estate.js', 'lib/alpineComponents/state-view.js']);

// The estate over a shell of the case's own.
async function estate(t, shell) {
  window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, ...shell };
  const m = await mount(window, 'estate()');
  t.after(m.done);
  return m;
}

test('the Sessions pane\'s age pill refreshes both caches when tapped, and shows a refresh icon', async (t) => {
  let refreshed = 0;
  const { el, data } = await estate(t, { refreshActivityGroup: () => { refreshed++; }, goState: () => assert.fail('went to State') });
  data.openedPanes.sessions = true;
  // The pane's first draw is one long block, over eight seconds on a crowded machine.
  const pill = await until(() => el.querySelector('[data-at="session-age"] button'), 'the pane', 40000);
  assert.ok(pill.querySelector('.ph-arrow-clockwise'));
  assert.match(pill.dataset.titleTip, /tap to check both now/);
  pill.click();
  assert.equal(refreshed, 1);
});

test('sessionsBusy reflects both sessionsRefreshing and activityGroupRefreshing', async (t) => {
  const { data } = await estate(t, { sessionsRefreshing: false, activityGroupRefreshing: false });
  const busy = (now) => { Object.assign(window.__app, now); return data.sessionsBusy; };
  assert.equal(busy({}), false);
  assert.equal(busy({ sessionsRefreshing: true }), true);
  assert.equal(busy({ sessionsRefreshing: false, activityGroupRefreshing: true }), true);
  assert.equal(busy({ activityGroupRefreshing: false }), false);
});

const activity = { verb: 'Refreshing activity', done: 4, total: 10, unit: 'repos' };
test('crawlLabel falls back to activity progress during activityGroupRefreshing', async (t) => {
  const { data } = await estate(t, { activityGroupRefreshing: true, crawlProgress: { sessions: null, activity } });
  assert.equal(data.crawlLabel('sessions'), 'Refreshing activity · 4 of 10 repos');
});

test('crawlLabel prefers sessions progress over activity while activityGroupRefreshing', async (t) => {
  const { data } = await estate(t, { activityGroupRefreshing: true, crawlProgress: { sessions: { verb: 'Reading sessions', done: 1, total: 2, unit: 'files' }, activity } });
  assert.equal(data.crawlLabel('sessions'), 'Reading sessions · 1 of 2 files');
});

test('branchesDatedSessions captures query, response, and extracted metadata in window.__graphQLByRepo', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.GH = class { constructor(conf = {}) { this.repo = conf.repo || ''; this.headers = {}; } };
  runLib(window, 'lib/gh-fetch.js');

  const gh = new window.GH({ repo: 'owner/test-repo' });
  const mockNodes = [
    {
      name: 'claude/feat-1',
      target: {
        oid: 'sha123',
        committedDate: '2026-09-21T10:00:00Z',
        messageHeadline: 'Feat headline',
        history: {
          nodes: [
            { messageBody: 'Some commit\n\nClaude-Session: https://claude.ai/code/session_abc123' },
          ],
        },
      },
    },
  ];

  let sentQuery = null;
  window.fetch = async (url, opts) => { sentQuery = JSON.parse(opts.body).query; return ({
    ok: true,
    json: async () => ({
      data: {
        repository: {
          refs: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: mockNodes,
          },
        },
      },
    }),
  }); };

  const result = await gh.branchesDatedSessions(10, 10, 8);
  assert.equal(result.branches.length, 1);
  assert.equal(result.branches[0].name, 'claude/feat-1');
  assert.equal(result.sessions['claude/feat-1'], 'https://claude.ai/code/session_abc123');

  const captured = window.__graphQLByRepo['owner/test-repo'];
  assert.ok(captured, 'snapshot exists for owner/test-repo');
  assert.equal(captured.repo, 'owner/test-repo');
  assert.match(sentQuery, /^query BranchesDatedSessions\(/);
  assert.equal(captured.query, sentQuery, 'the snapshot records the query that was sent');
  assert.equal(captured.branches.length, 1);
  assert.equal(captured.sessions['claude/feat-1'], 'https://claude.ai/code/session_abc123');
  assert.ok(captured.raw, 'raw response data captured');
  assert.equal(window.__lastActivityGraphQL, captured, 'last activity GraphQL holds the same snapshot');
});

test('the State view\'s query inspector reads every repository\'s snapshot, or one', async (t) => {
  window.__app = { REGISTRY_REPO: 'mehrlander/web-tools-private', estateRepos: [{ repo: 'mehrlander/web-tools' }, { repo: 'mehrlander/other-repo' }] };
  const { data: sv, done } = await mount(window, 'stateView()');
  t.after(done);
  assert.equal(sv.graphQLTab, 'response');
  assert.equal(sv.graphQLRepo, 'all', 'defaults to all repositories');
  assert.equal(sv.currentGraphQL, null, 'currentGraphQL is null when no repo snapshots exist');

  window.__graphQLByRepo = {
    'mehrlander/web-tools': {
      repo: 'mehrlander/web-tools',
      at: '2026-09-21T10:00:00Z',
      duration: 120,
      branchesCount: 2,
      sessionsCount: 1,
      branches: [{ name: 'main', date: '2026-09-21T09:00:00Z' }, { name: 'feat-1', date: '2026-09-21T10:00:00Z' }],
      sessions: { 'feat-1': 'https://claude.ai/code/session_1' },
      ordered: true,
      raw: { repository: { refs: { nodes: [] } } },
    },
    'mehrlander/other-repo': {
      repo: 'mehrlander/other-repo',
      at: '2026-09-21T11:00:00Z',
      duration: 80,
      branchesCount: 1,
      sessionsCount: 1,
      branches: [{ name: 'dev', date: '2026-09-21T11:00:00Z' }],
      sessions: { 'dev': 'https://claude.ai/code/session_2' },
      ordered: true,
      raw: { repository: { refs: { nodes: [] } } },
    },
  };

  // Aggregated view
  const all = sv.currentGraphQL;
  assert.equal(all?.isAll, true);
  assert.equal(all?.repoCount, 2);
  assert.equal(all?.branchesCount, 3);
  assert.equal(all?.duration, 200);
  assert.equal(all?.branches[0].name, 'dev', 'sorted newest first');
  assert.equal(all?.branches[0].repo, 'mehrlander/other-repo');

  // Single repo view
  sv.graphQLRepo = 'mehrlander/web-tools';
  assert.equal(sv.currentGraphQL?.repo, 'mehrlander/web-tools');
  assert.equal(sv.currentGraphQL?.branchesCount, 2);

  assert.ok(sv.graphQLReposList.includes('all'));
  assert.ok(sv.graphQLReposList.includes('mehrlander/web-tools'));
  assert.ok(sv.graphQLReposList.includes('mehrlander/other-repo'));
  assert.ok(sv.graphQLReposList.includes('mehrlander/web-tools-private'));

  window.__app.estateRepos.push('mehrlander/by-name', { repo: 'no-owner' }, {});
  assert.deepEqual(Array.from(sv.graphQLReposList), ['all', 'mehrlander/web-tools', 'mehrlander/other-repo',
    'mehrlander/by-name', 'mehrlander/web-tools-private'], 'an entry with no owner cannot be queried, so the menu leaves it out');
});
