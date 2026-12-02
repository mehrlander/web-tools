// alpineComponents/estate.js — the Sessions pane's Programs tab.
//
// A standing session is the one whose claude.ai id a program declaration names
// as its `session`, the test skills/hooks/session-detail-caption.py's
// standing() applies. The pane reads the declarations off the shell's
// sidebarPrograms, leaves those sessions out of the List, and draws them on the
// Programs tab one row per program. Driven over a stub GH; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine } from './bootstrap.mjs';

class StubGH {
  constructor(conf = {}) { this.repo = conf.repo || ''; this.ref = conf.ref || 'main'; }
  ago() { return 'recently'; }
  async get() { throw new Error('404'); }
  async ls() { throw new Error('404'); }
  async req() { return { default_branch: 'main', description: '', private: true, pushed_at: '' }; }
}

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = StubGH;
const PROGRAMS = [
  { key: 'me/tools:sessions', repo: 'me/tools', name: 'sessions', label: 'Sessions', scope: 'replies', icon: 'ph-gauge',
    session: 'session_01StandingAAA' },
  { key: 'me/tools:content', repo: 'me/tools', name: 'content', label: 'Content', scope: 'docs', icon: 'ph-gauge',
    session: 'session_01StandingBBB' },
  { key: 'me/tools:draft', repo: 'me/tools', name: 'draft', label: 'Draft', scope: '', icon: 'ph-gauge', session: '' },
];
window.__shell = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools',
                   quickLinks: [], hasToken: () => true, _authState: 'auth',
                   sessionListSpec: '', setSessionList(spec){ this.sessionListSpec = spec || ''; },
                   sidebarPrograms: PROGRAMS };

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/branch-status.js',
  'lib/kits/surface.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/alpineComponents/estate.js',
]);
const data = Alpine.$data(window.document.getElementById('es'));

const record = (id, day, agent, extra = {}) =>
  ({ id, agent, day, started: day + 'T00:00:00Z', ended: day + 'T01:00:00Z',
     repos: [], branches: [], mins: 60, ask: 'do a thing', state: 'ready', ...extra });

const ROWS = [
  record('01Standi', '2026-11-29', 'https://claude.ai/code/session_01StandingAAA', {
    topicStatus: [
      { topic: 'Programs tab', status: 'open', waits_on: 'owner', waiting: 'the wording' },
      { topic: 'Research paths', status: 'open', waits_on: 'session' },
      { topic: 'Old work', status: 'done' },
    ] }),
  record('ordinary', '2026-11-28', 'https://claude.ai/code/session_01OrdinaryCCC'),
];

const seed = () => {
  data.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [] } } };
  data.sessionRows_ = ROWS;
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  window.__shell.sessionListSpec = '';
  data.sessionScope = 'all';
};

test('the standing test is the declared session id, as the hook reads it', () => {
  seed();
  assert.equal(data.standingPrograms.map(p => p.name).join(), 'sessions,content');
  assert.equal([...data.standingKeys].sort().join(), '01StandingAAA,01StandingBBB');
});

test('the List leaves the standing sessions out', () => {
  seed();
  assert.equal(data.sessionNodes.map(n => n.id).join(), 'ordinary');
});

test('an address list still draws a standing session it names', () => {
  seed();
  window.__shell.sessionListSpec = '01Standi';
  data.sessionScope = 'list';
  assert.equal(data.sessionNodes.map(n => n.id).join(), '01Standi');
});

test('the Programs tab draws one row per program, with its open topics by who they wait on', () => {
  seed();
  const rows = data.standingRows;
  assert.equal(rows.map(r => r.p.name).join(), 'sessions,content');
  const [s, c] = rows;
  assert.equal(s.row.id, '01Standi');
  assert.equal(s.open.map(t => t.topic).join(), 'Programs tab,Research paths');
  assert.equal(s.waits.map(w => w.w + ':' + w.n).join(), 'owner:1,session:1');
  assert.equal(s.url, 'https://claude.ai/code/session_01StandingAAA');
  // A program whose session has no record yet still gets its row.
  assert.equal(c.row, null);
  assert.equal(c.open.length, 0);
});
