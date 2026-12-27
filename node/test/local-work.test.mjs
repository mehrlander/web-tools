import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine, tick, withMarkdown } from './bootstrap.mjs';

const window = withMarkdown({});
new Function('window', readFileSync(repoRoot + '/lib/kits/local-work.js', 'utf8'))(window);
const W = window.LocalWork;
test('stale and missing observations never claim live state', () => {
  const now = Date.parse('2026-11-11T12:00:00Z');
  assert.equal(W.stale({observedAt:'2026-11-11T11:00:00Z'}, now), '60 minutes old');
  assert.equal(W.stale({observedAt:'2026-11-11T11:55:00Z'}, now), '');
  assert.equal(W.stale({}, now), 'age unknown');
  assert.equal(W.stale({observedAt:'2026-11-11T12:10:00Z'}, now), 'age unknown');
});
test('publication and incorporation remain independent', () => {
  const row = {publication:'pushed', changed:2, integration:'incorporated'};
  assert.equal(W.preservation(row), 'Committed content pushed');
  assert.equal(W.integration(row), 'Committed content is in the default branch');
  assert.equal(W.preservation({}), 'Publication unknown');
  assert.equal(W.preservation({publication:'local-commits'}), 'Ahead of the checked branch');
  assert.notEqual(W.preservation({publication:'local-commits'}), W.preservation({publication:'pushed'}));
});
test('query includes path associations and session links reject arbitrary destinations', () => {
  assert.equal(W.rows({checkouts:[{scope:'repositories',path:'old-thread',sessions:[{title:'Excel assessment'}]}]}, 'excel old').length, 1);
  assert.equal(W.sessionUrl('javascript:alert(1)'), '');
  assert.ok(W.sessionUrl('aa11bb22').includes('view=sessions&item=aa11bb22'));
  assert.ok(W.sessionUrl('aa11bb22', 'sessions/2026/09/2026-09-19-aa11bb22.json').includes('pages/session.html#gh='), 'older records open without membership in the capped recent-session cache');
});

test('Checkouts follows the gh layout without treating cached paths as a disk verification', () => {
  for (const path of ['legacy-clone', 'project/main', 'project/worktrees/fix', '_checks', 'archive/main']) {
    assert.equal(W.isRepositoryCheckout({scope:'repositories',path}), true, path);
  }
  for (const path of ['project/archive/old', '_checks/verify', '_archive', '_Archive/main',
    'project/worktrees/_archive', '.workspace-migration-project/main', 'project/worktrees/.workspace-migration-task',
    'project/other', 'project/worktrees/task/extra', '/project', 'project//main', 'project/../main',
    'C:/project', 'project\\main', 'project./main', 'project/worktrees/task ', 'project\u0000']) {
    assert.equal(W.isRepositoryCheckout({scope:'repositories',path}), false, path);
  }
  for (const scope of ['code', 'threads', undefined]) {
    assert.equal(W.isRepositoryCheckout({scope,path:'project/main'}), false, String(scope));
  }
  assert.equal(W.isRepositoryCheckout(null), false);
  assert.equal(W.scopeNotice(null), '');
  assert.equal(W.scopeNotice({coverage:{roots:['repositories']},checkouts:[{scope:'repositories',path:'project/main'}]}), '');
  assert.match(W.scopeNotice({coverage:{roots:['repositories','code']},checkouts:[]}), /fresh companion observation/);
  assert.match(W.scopeNotice({coverage:{roots:['repositories']},checkouts:[{scope:'threads',path:'project/main'}]}), /1 saved entry.*omitted/);
});

test('old observations limit checkout rows and counts while retaining every local conversation', async () => {
  const {window: browser} = makeWindow({html:'<div id="local" x-data="localWork()"></div><div id="talks" x-data="localWork(\'conversations\')"></div>'});
  const checkout = (id, path, scope, store, changed = 0) => ({
    id, path, scope, store, branch:'main', repo:'fixture/' + id,
    publication:'pushed', integration:'incorporated', changed, untracked:0, ignored:0, state:'ready',
  });
  const payload = {
    schema:1, observedAt:'2026-12-09T12:00:00Z',
    coverage:{complete:true, roots:['repositories','code','threads'], sessions:[]},
    checkouts:[
      checkout('kept', 'project/main', 'repositories', 'shared'),
      checkout('task', 'project/worktrees/task', 'repositories', 'shared', 1),
      checkout('code-only', 'experiment', 'code', 'code-store', 3),
      checkout('thread-only', 'thread', 'threads', 'thread-store', 4),
      checkout('archive-only', 'project/archive/old', 'repositories', 'archive-store', 5),
      checkout('check-only', '_checks/verify', 'repositories', 'check-store', 6),
    ],
    stores:[{id:'shared',stashes:2},{id:'code-store',stashes:10},{id:'thread-store',stashes:20},
      {id:'archive-store',stashes:30},{id:'check-store',stashes:40}],
    standalone:[],
    sessions:[
      {id:'aa11bb22',title:'Repository conversation',provider:'Codex',ended:'2026-12-09',capture:{state:'complete',source:'log'}},
      {id:'cc33dd44',title:'Historical thread conversation',provider:'Gemini',ended:'2026-11-01',capture:{state:'complete',source:'log'}},
    ],
  };
  const original = JSON.stringify(payload);
  browser.GH = class { async get() { return {text:JSON.stringify(payload)}; } };
  browser.__app = {REGISTRY_REPO:'fixture/private'};
  const Alpine = await startAlpine(browser, ['lib/kits/repo-address.js','lib/kits/local-work.js','lib/alpineComponents/local-work.js']);
  await tick(5);
  const host = browser.document.getElementById('local'), talks = browser.document.getElementById('talks');
  const data = Alpine.$data(host), conversations = Alpine.$data(talks);
  assert.deepEqual(Array.from(data.matched, row => row.id), ['task','kept']);
  assert.deepEqual(Array.from(data.states, state => [state.key,state.count]), [['changes',1],['current',1]]);
  assert.equal(data.stashes, 2, 'only Git stores represented by retained checkouts contribute, once per shared store');
  assert.match(host.querySelector('[data-slot="checkout-coverage"]').textContent, /4 saved entries.*omitted/);
  assert.doesNotMatch(host.textContent, /fixture\/(code-only|thread-only|archive-only|check-only)/);
  data.activityQuery = 'thread-only';
  await tick(2);
  assert.equal(data.matched.length, 0, 'search cannot bring out-of-scope checkout rows back');
  assert.match(talks.textContent, /Repository conversation/);
  assert.match(talks.textContent, /Historical thread conversation/);
  assert.equal(talks.querySelector('[data-slot="checkout-coverage"]'), null, 'the checkout scope notice does not appear in Conversations');
  assert.equal(conversations.snapshot.sessions.length, 2);
  assert.equal(data.snapshot.checkouts.length, 6, 'the complete saved observation remains available without mutation');
  assert.equal(JSON.stringify(payload), original);
  browser.close();
});

test('a loaded observation mounts checkout rows and survives a failed refresh', async () => {
  const {window: browser} = makeWindow({html:'<div id="local" x-data="localWork()"></div>'});
  let fail = false, schema2 = false;
  browser.GH = class {
    async get() {
      if (fail) throw new Error('offline');
      if (schema2) return {text:JSON.stringify({schema:2,checkouts:[]})};
      return {text:JSON.stringify({schema:1,observedAt:'2026-11-11T12:00:00Z',coverage:{complete:true,sessions:[]},
        stores:[],standalone:[],sessions:[],checkouts:[{id:'checkout',path:'project',scope:'repositories',
          branch:'main',repo:'fixture/project',publication:'pushed',integration:'incorporated',changed:1,untracked:0,ignored:0,state:'ready'}]})};
    }
  };
  browser.__app = {REGISTRY_REPO:'fixture/private'};
  const Alpine = await startAlpine(browser, ['lib/kits/repo-address.js','lib/kits/local-work.js','lib/alpineComponents/local-work.js']);
  await tick(5);
  const host = browser.document.getElementById('local'), data = Alpine.$data(host);
  assert.equal(host.querySelectorAll('article').length, 1);
  assert.equal(data.stateOf(data.visible[0]).key, 'changes', 'working-file changes set the row\'s state');
  const name = host.querySelector('a.link');
  assert.equal(name.getAttribute('aria-label'), 'fixture/project');
  // own way: jsdom has no width, so the class is the only sign of what a phone drops
  assert.deepEqual([...name.children].map((s) => [s.textContent, s.className]), [['fixture/', 'max-sm:hidden'], ['project', '']], 'a phone drops the owner, not the name');
  assert.ok(host.querySelector('[role=img][aria-label=Changes]'), 'the row draws its state glyph');
  assert.equal(host.querySelector('[data-part=changes]').textContent, '1 uncommitted change', 'only the counts that are not zero are said');
  assert.doesNotMatch(host.textContent, /Committed content/, 'a checkout that is as it should be is not described');
  fail = true;
  await data.load();
  assert.equal(data.snapshot.checkouts.length, 1);
  assert.match(data.error, /^Checkouts not read, showing those of \d/);
  assert.match(data.errorTip, /^offline\. The Lenovo writes /, 'the reason, and what is on the page instead');
  fail = false; schema2 = true; data.error = '';
  await data.load();
  assert.equal(data.snapshot.checkouts.length, 1, 'an unknown schema version is rejected, not adopted');
  assert.match(data.errorTip, /format is one this page does not know/);
  browser.close();
});

test('a folded repository keeps the worktrees with work to attend to, and shows the rest on toggle or filter', async () => {
  const {window: browser} = makeWindow({html:'<div id="local" x-data="localWork()"></div>'});
  const payload = {
    schema: 1,
    observedAt: '2026-12-08T12:00:00Z',
    coverage: { complete: true, roots: ['repositories'], sessions: [] },
    stores: [],
    standalone: [],
    sessions: [],
    checkouts: [
      {
        id: 'zeta-main', path: 'zeta/main', displayName: 'main', scope: 'repositories',
        branch: 'main', repo: 'fixture/zeta', publication: 'pushed', integration: 'incorporated',
        changed: 0, untracked: 0, ignored: 0, state: 'ready',
        main: { branch: 'main', state: 'current', ahead: 0, behind: 0 },
        branchStatus: { state: 'main' },
      },
      {
        id: 'alpha-feat', path: 'alpha/worktrees/feat', displayName: 'feat', scope: 'repositories',
        branch: 'gemini/feat', repo: 'fixture/alpha', publication: 'local-commits', integration: 'unknown',
        changed: 2, untracked: 1, ignored: 0, state: 'ready',
        main: { branch: 'main', state: 'ahead', ahead: 1, behind: 0 },
        branchStatus: { state: 'open', number: 42, title: 'Improve layout', url: 'https://github.com/fixture/alpha/pull/42' },
      },
      {
        id: 'alpha-bad-url', path: 'alpha/worktrees/other', displayName: 'other', scope: 'repositories',
        branch: 'gemini/other', repo: 'fixture/alpha', publication: 'pushed', integration: 'unknown',
        changed: 0, untracked: 0, ignored: 0, state: 'ready',
        main: { branch: 'main', state: 'current', ahead: 0, behind: 0 },
        branchStatus: { state: 'open', number: 99, title: 'Bad URL', url: 'javascript:alert(1)' },
      },
      {
        id: 'alpha-main', path: 'alpha/main', displayName: 'main', scope: 'repositories',
        branch: 'main', repo: 'fixture/alpha', publication: 'pushed', integration: 'incorporated',
        changed: 0, untracked: 0, ignored: 0, state: 'ready',
        main: { branch: 'main', state: 'current', ahead: 0, behind: 0 },
        branchStatus: { state: 'main' },
        mainSync: { state: 'blocked', reason: 'local-changes', folder: 'alpha/main', checkedAt: '2026-12-08T12:00:00Z' },
      },
    ],
  };
  browser.GH = class { async get() { return { text: JSON.stringify(payload) }; } };
  browser.__app = { REGISTRY_REPO: 'fixture/private' };
  const Alpine = await startAlpine(browser, ['lib/kits/repo-address.js', 'lib/kits/local-work.js', 'lib/alpineComponents/local-work.js']);
  await tick(5);
  const host = browser.document.getElementById('local');
  const data = Alpine.$data(host);

  assert.equal(data.pane, 'checkouts', 'with no argument the component draws the checkouts pane');
  assert.deepEqual(Array.from(data.groups, g => g.name), ['fixture/alpha', 'fixture/zeta'], 'a repository with work to attend to leads, the rest in name order');
  assert.equal(data.groups[0].primary.path, 'alpha/main', 'main checkout is selected as primary');
  assert.deepEqual(Array.from(data.groups[0].others, r => r.path), ['alpha/worktrees/feat', 'alpha/worktrees/other'], 'dirty worktree sorts before clean worktree');

  const worktreesContainer = host.querySelector('[data-slot="worktrees"]');
  assert.ok(worktreesContainer);
  const shown = () => worktreesContainer.querySelectorAll('article').length;
  assert.equal(shown(), 1, 'folded, only the worktree with uncommitted work shows');
  assert.ok(host.querySelector('[data-part=update-held][aria-label="Automatic update held: folder has local changes"]'), 'a held update is a mark that names its reason');
  assert.ok(host.querySelector('a[href="https://github.com/fixture/alpha/pull/42"]'), 'valid PR URL renders as link');
  assert.equal(host.querySelector('a[href^="javascript:"]'), null, 'invalid PR URL is rejected');

  assert.equal(browser.LocalWork.groups([{ path: 'a' }, { path: 'b' }]).length, 2, 'checkouts of no repository are not one group');

  const toggle = host.querySelector('button[aria-expanded]');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  toggle.click();
  await tick(2);
  assert.equal(shown(), 2, 'clicking the toggle shows every worktree');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');

  toggle.click();
  await tick(2);
  assert.equal(shown(), 1, 'clicking it again folds the rest away');

  data.stateFilter = 'changes';
  await tick(2);
  assert.equal(data.groups[0].primary.path, 'alpha/worktrees/feat');
  assert.equal(host.querySelector('button[aria-expanded]').style.display, 'none', 'a filter holds groups open, so the fold button is gone');
  data.stateFilter = '';
  data.activityQuery = 'alpha';
  await tick(2);
  assert.equal(data.groups.length, 1);
  assert.equal(data.groups[0].others.length, 2);
  assert.equal(shown(), 2, 'a matching query shows every worktree');
  data.activityQuery = '';
  await tick(2);
  assert.equal(shown(), 1, 'clearing the query folds it again');
  browser.close();
});

test('a host names the pane: the Sessions view mounts the conversations, with no checkout rows', async () => {
  const {window: browser} = makeWindow({html:'<div id="local" x-data="localWork(\'conversations\')"></div>'});
  browser.GH = class { async get() { return {text:JSON.stringify({schema:1,observedAt:'2026-12-09T12:00:00Z',coverage:{complete:true,sessions:[]},
    stores:[],standalone:[],checkouts:[{id:'c',path:'p',repo:'fixture/p',publication:'pushed',changed:0,untracked:0,ignored:0,state:'ready'}],
    sessions:[{id:'aa11bb22',title:'Captured talk',provider:'Codex',ended:'2026-12-09',capture:{state:'complete',source:'log'}}]})}; } };
  browser.__app = {REGISTRY_REPO:'fixture/private'};
  const Alpine = await startAlpine(browser, ['lib/kits/repo-address.js','lib/kits/local-work.js','lib/alpineComponents/local-work.js']);
  await tick(5);
  const host = browser.document.getElementById('local'), data = Alpine.$data(host);
  assert.equal(data.pane, 'conversations');
  assert.equal(host.querySelector('section').getAttribute('aria-label'), 'Local conversations');
  assert.ok(!host.querySelector('[role=tablist]'), 'the pane draws no tab row of its own');
  assert.match(host.textContent, /Captured talk/);
  browser.close();
});

test('the conversations open on the ones the owner ran, newest first, under the query, each row a link', async () => {
  const {window: browser} = makeWindow({html:'<div id="local" x-data="localWork(\'conversations\')"></div>'});
  const talk = (id, kind, title, ended, more = {}) => ({id, kind, title, provider:'codex', ended, parent:null, capture:{state:'partial',source:'rollout'}, ...more});
  browser.GH = class { async get() { return {text:JSON.stringify({schema:1,observedAt:'2026-12-09T12:00:00Z',
    coverage:{complete:true,sessions:[{captured:1,examined:2,providers:[{provider:'codex',captured:1,examined:2,catalog:9,unavailable:0}]}]},
    stores:[],standalone:[],checkouts:[],sessions:[
      talk('aa11bb22','user','Older talk','2026-12-01T10:00:00.123456Z'), talk('bb11bb22','guardian_review','Guardian review','2026-12-03T10:00:00Z',{parent:{short:'aa11bb22'}}),
      talk('cc11bb22','user','','2026-12-02T10:00:00Z')]})}; } };
  browser.__app = {REGISTRY_REPO:'fixture/private'};
  const Alpine = await startAlpine(browser, ['lib/kits/repo-address.js','lib/kits/local-work.js','lib/alpineComponents/local-work.js']);
  await tick(5);
  const host = browser.document.getElementById('local'), data = Alpine.$data(host);
  assert.deepEqual(Array.from(data.shownTalks, s => s.id), ['cc11bb22','aa11bb22']);
  assert.deepEqual(Array.from(data.kinds, k => [k.key,k.count]), [['user',2],['guardian_review',1]]);
  assert.equal(host.querySelectorAll('a[data-part="item"]').length, 2, 'an untitled conversation is a link too');
  assert.doesNotMatch(host.textContent, /123456Z/);
  assert.match(data.coverageNote, /codex: 1 captured of 2 examined/);
  data.kindFilter = '';
  await tick(2);
  assert.equal(host.querySelectorAll('a[data-part="item"]').length, 3);
  assert.equal(data.talkNote(data.talks[0]), 'from Older talk');
  data.activityQuery = 'older'; data.kindFilter = 'user';
  await tick(2);
  assert.deepEqual(Array.from(data.shownTalks, s => s.id), ['aa11bb22']);
  browser.close();
});

test('a checkout says how far behind it is, what is unconfirmed and which conversations ran in it', async () => {
  const {window: browser} = makeWindow({html:'<div id="local" x-data="localWork()"></div>'});
  const row = (id, more) => ({ id, path: id + '/main', scope: 'repositories', branch: 'main', repo: 'fixture/' + id, publication: 'pushed',
    integration: 'incorporated', changed: 0, untracked: 0, ignored: 0, state: 'ready', checkedAt: '2026-12-08T11:50:00Z', main: { branch: 'main', state: 'current', ahead: 0, behind: 0 }, ...more });
  browser.GH = class { async get() { return { text: JSON.stringify({ schema: 1, observedAt: '2026-12-08T12:00:00Z', coverage: { complete: true, sessions: [] }, stores: [], sessions: [], checkouts: [
    row('late', { main: { branch: 'main', state: 'behind', ahead: 0, behind: 492 } }),
    row('partial', { integration: 'unknown', main: { branch: 'main', state: 'incomplete-history', ahead: null, behind: null }, checkedAt: '2026-12-06T12:00:00Z' }),
    row('talked', { sessions: [{ id: 'abcdef12', provider: 'codex', title: 'Codex session', ended: '2026-12-01T12:00:00Z' }, { id: 'abcdef13', provider: 'codex', title: 'Studio', ended: '' }] }),
  ] }) }; } };
  browser.__app = { REGISTRY_REPO: 'fixture/private' };
  const Alpine = await startAlpine(browser, ['lib/kits/repo-address.js', 'lib/kits/panel-tip.js', 'lib/kits/local-work.js', 'lib/alpineComponents/local-work.js']);
  await tick(5);
  const host = browser.document.getElementById('local'), data = Alpine.$data(host);
  const [late, partial, talked] = data.groups.map(g => g.primary);
  assert.equal(host.querySelector('[data-part=behind]').textContent, '492');
  assert.equal(data.stateOf(partial).key, 'unconfirmed', 'incomplete history is not called current');
  assert.deepEqual(Array.from(data.exceptions(partial)), ['Incomplete history']);
  assert.deepEqual([data.lateCheck(late), /^GitHub checked /.test(data.lateCheck(partial))], ['', true]);
  assert.deepEqual(Array.from(data.exceptions(talked)), []);
  const button = [...host.querySelectorAll('[data-checkout-sessions]')].find(b => b.style.display !== 'none');
  button.click();
  await tick(5);
  assert.deepEqual([...host.querySelectorAll('[data-slot="checkout-sessions"] a')].map(a => a.firstElementChild.textContent), ['Untitled', 'Studio']);
  button.click();
  await tick(2);
  assert.equal(data.talk, null, 'a second press closes it');
  browser.close();
});
