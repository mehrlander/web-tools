// The Sessions pane's age pill and progress line while a refresh runs, and
// the record branchesDatedSessions keeps of each query.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, runLib, startAlpine, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
Object.assign(window, { TOKEN: 'tok', GH: fakeGH({ answers: { '/user/repos': [] } }).GH, gh: { load: async () => {} } });
await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/branch-status.js', 'lib/kits/surface.js', ...ESTATE_FILES]);

// The estate over a shell of the case's own.
async function estate(t, shell) {
  window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, ...shell };
  const m = await mount(window, 'estate()');
  t.after(m.done);
  await openEstateParts(m.data);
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
});
