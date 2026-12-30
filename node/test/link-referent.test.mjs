// lib/kits/link-referent.js: what a dropped link refers to, for the FAB's
// reception card (inquiries/drop-reception-ty6mwn.md in web-tools-private).
// The sketch reads the address alone; resolve() adds one or two reads through
// the env the caller supplies, here a stub, so each kind's referent is held
// without the network.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

const notes = [], jobs = [];
const w = { __note: (e, about) => notes.push([e.message, about.why]), __job: (name, opts, fn) => { jobs.push([name, opts.cause]); return fn(); } };
loadKit('link-route', { window: w });
loadKit('inquiry-records', { window: w });
const { LinkReferent: R } = loadKit('link-referent', { window: w });

const APP = 'https://mehrlander.github.io/web-tools/app/';
const LOOK = {
  id: '261215-dl2a00', intro: 'Held documentation edits grouped by matter, the reason each set was made',
  steps: [{ at: 'css:x', say: 'Each group opens on its matter\'s why.' }, { at: 'css:y', say: 'Two' }, { at: 'css:z' }, { at: 'css:w' }],
  page: 'app/?view=docs', repo: 'mehrlander/web-tools', pr: 2154,
};
const ROUTES = [{ key: 'docs', label: 'Context', what: 'Documentation, as one list of every document: docs/docs.csv and more.' },
  { key: 'program', label: 'Program', what: 'One program\'s page. Its measures and records.' }];
const files = {
  'mehrlander/web-tools:docs/APP.md': '---\ntitle: x\n---\n# The Web Tools app\n\nIt browses any repo.\n',
  'mehrlander/web-tools-private:inquiries/drop-reception-ty6mwn.md': '---\nid: drop-reception-ty6mwn\ntitle: Receive dropped links in the floor panel\nstatus: open\nopened: 2026-12-08\nprogram: content\n---\n# T\n\nGoal: a decision on where the app receives a drop.\n',
  'mehrlander/web-tools-private:inquiries/as-data-abc123.json': JSON.stringify({ id: 'as-data-abc123', title: 'Kept as data', status: 'closed', goal: 'one file.' }),
  'mehrlander/web-tools-private:user-calls/28cc5a0f-close-env-harness.json': JSON.stringify({ id: '28cc5a0f-close-env-harness', kind: 'decision', status: 'open', created: '2026-12-14T08:27:27+00:00', question: 'Close env-in-harness?', recommend: 'Close, split Q5' }),
};
const api = {
  'mehrlander/web-tools:pulls/12': { number: 12, title: 'Drop card shows the referent', state: 'closed', merged_at: '2026-12-15T00:00:00Z', draft: false,
    user: { login: 'mehrlander' }, head: { ref: 'claude/x' }, base: { repo: { full_name: 'mehrlander/web-tools' } }, body: '## What this PR does\nShows the thing.' },
};
const env = {
  look: async (id) => { if (id !== LOOK.id) throw new Error('none'); return LOOK; },
  routes: async () => ROUTES,
  viewIcon: (k) => ({ docs: 'ph-books', program: 'ph-compass' })[k] || '',
  gh: (repo) => ({
    get: async (p) => { const t = files[repo + ':' + p]; if (t == null) throw Object.assign(new Error('404'), { status: 404 }); return { text: t }; },
    req: async (p) => { const j = api[repo + ':' + p]; if (!j) throw new Error('404'); return j; },
  }),
};

test('a look link is the walkthrough: its intro, step count, first note and the view it opens', async () => {
  const uri = APP + '?view=docs#look=261215-dl2a00';
  const reading = { kind: 'app address', opens: '/web-tools/app/?view=docs#look=261215-dl2a00', where: 'Context view', view: 'Context' };
  const s = R.sketch(uri, reading, env);
  assert.equal(s.noun, 'Walkthrough');
  assert.equal(s.title, 'Walkthrough 261215-dl2a00', 'the sketch names the id until the record is read');
  const r = await R.resolve(uri, reading, env);
  assert.equal(r.title, LOOK.intro);
  assert.equal(r.sub, '4 steps · Opens Context view');
  assert.equal(r.note, 'Each group opens on its matter\'s why.');
  assert.deepEqual(r.chips, [{ icon: 'ph-books', label: 'Context view' }, { icon: 'ph-git-pull-request', label: 'web-tools#2154' }]);
});

test('a view address is the view: its name, icon and the first clause of its gloss, with its selection', async () => {
  const uri = APP + '?view=program&program=content&tab=records';
  const reading = { kind: 'app address', opens: '/web-tools/app/?view=program&program=content&tab=records', where: 'Program view, Content', view: 'Program' };
  const r = await R.resolve(uri, reading, env);
  assert.equal(r.noun, 'View');
  assert.equal(r.icon, 'ph-compass');
  assert.equal(r.title, 'Program view');
  assert.equal(r.note, 'One program\'s page');
  assert.deepEqual(r.chips.map(c => c.label), ['Records', 'content']);
  const ctx = await R.resolve(APP + '?view=context', { kind: 'app address', opens: '/web-tools/app/?view=context', where: 'Context view' }, env);
  assert.equal(ctx.title, 'Context view', '?view=context is the docs route');
  assert.equal(ctx.note, 'Documentation, as one list of every document');
});

test('a pull request is its title, number, state and repo', async () => {
  const r = await R.resolve('https://github.com/mehrlander/web-tools/pull/12', { kind: 'pull request', repo: 'mehrlander/web-tools', pr: '12' }, env);
  assert.equal(r.title, 'Drop card shows the referent');
  assert.deepEqual(r.state, { label: 'Merged', tone: 'secondary' });
  assert.equal(r.sub, 'web-tools#12 · mehrlander · claude/x');
  assert.equal(r.icon, 'ph-git-merge');
  const draft = R.fromPull({ number: 3, title: 'T', state: 'open', draft: true, base: { repo: { full_name: 'a/b' } } });
  assert.deepEqual(draft.state, { label: 'Draft', tone: 'neutral' });
});

test('a repository file is its name, folder and head', async () => {
  const reading = { kind: 'repository file', repo: 'mehrlander/web-tools', ref: 'main', path: 'docs/APP.md' };
  const r = await R.resolve('https://github.com/mehrlander/web-tools/blob/main/docs/APP.md', reading, env);
  assert.equal(r.title, 'APP.md');
  assert.equal(r.sub, 'mehrlander/web-tools · docs · 6 lines');
  assert.equal(r.preview, '# The Web Tools app\nIt browses any repo.', 'front matter left out');
});

test('an inquiry and a user call are their titles and states', async () => {
  const inq = await R.resolve(APP + '?view=inquiries&item=drop-reception-ty6mwn', { kind: 'app address', opens: '/web-tools/app/?view=inquiries&item=drop-reception-ty6mwn', where: 'Inquiries view' }, env);
  assert.equal(inq.noun, 'Inquiry');
  assert.equal(inq.title, 'Receive dropped links in the floor panel');
  assert.deepEqual(inq.state, { label: 'Open', tone: 'info' });
  assert.equal(inq.note, 'a decision on where the app receives a drop.');
  // A GitHub link to its Markdown reads the data that replaced it.
  const md = `https://github.com/mehrlander/${'web-tools-private'}/blob/main/inquiries/as-data-abc123.md`, ctx = { loc: new URL(APP) };
  const kept = await R.resolve(md, w.LinkRoute.describe(md, w.LinkRoute.resolve(md, ctx), ctx), env);
  assert.deepEqual([kept.noun, kept.title, kept.note, kept.state.label], ['Inquiry', 'Kept as data', 'one file.', 'Closed']);
  const call = await R.resolve(APP + '?view=calls&item=28cc5a0f-close-env-harness', { kind: 'app address', opens: '/web-tools/app/?view=calls&item=28cc5a0f-close-env-harness', where: 'Calls view' }, env);
  assert.equal(call.noun, 'User call');
  assert.equal(call.title, 'Close env-in-harness?');
  assert.equal(call.note, 'Recommended: Close, split Q5');
});

test('an outside page is its host with the site\'s own favicon; a failed read keeps the sketch', async () => {
  const r = await R.resolve('https://www.example.org/docs/intro/', { kind: 'other' }, env);
  assert.equal(r.noun, 'Web page');
  assert.equal(r.title, 'example.org');
  assert.equal(r.sub, '/docs/intro');
  assert.equal(r.img, 'https://www.example.org/favicon.ico');
  const miss = await R.resolve('https://github.com/mehrlander/web-tools/pull/99', { kind: 'pull request', repo: 'mehrlander/web-tools', pr: '99' }, env);
  assert.equal(miss.title, 'web-tools#99', 'the sketch stands when the read fails');
  assert.deepEqual(miss.state, { label: 'Not read', tone: 'warning' });
  assert.deepEqual(notes.at(-1), ['404', 'the card shows only what the address says']);
  assert.ok(jobs.length && jobs.every(j => j[0] === 'dropped link' && j[1] === 'drop'), 'its reads belong to a named job');
  const bare = await R.resolve('https://github.com/mehrlander/web-tools/pull/12', { kind: 'pull request', repo: 'mehrlander/web-tools', pr: '12' }, {});
  assert.equal(bare.title, 'web-tools#12', 'with no env, the sketch');
});

test('an address with a bare percent sign is drawn as written', async () => {
  const r = await R.resolve('https://www.example.com/50%-off', { kind: 'other' }, env);
  assert.equal(r.title, 'example.com');
  assert.equal(r.sub, '/50%-off');
});

test('an old view key is the view the app opens for it', async () => {
  const r = await R.resolve(APP + '?view=usage', { kind: 'app address', opens: '/web-tools/app/?view=usage', where: 'Token usage view' }, { ...env, routes: async () => { throw new Error('offline'); } });
  assert.equal(r.title, 'Token usage view');
  assert.deepEqual(notes.at(-1), ['offline', 'the view is named by its key']);
  assert.equal(r.state, null, 'the thing itself was not what failed');
});

test('a call that GitHub refuses is not looked for among the closed ones, and one that has closed is', async () => {
  const uri = APP + '?view=calls&item=a1b2c3d4-gone', asked = [];
  const resolve = (first) => R.resolve(uri, { kind: 'app address', opens: '/web-tools/app/?view=calls&item=a1b2c3d4-gone', where: 'Calls view' }, { ...env, gh: () => ({ get: async (p) => {
    asked.push(p);
    if (/closed\//.test(p)) return { text: JSON.stringify({ id: 'a1b2c3d4-gone', question: 'Which way?', status: 'closed' }) };
    throw Object.assign(new Error('GitHub Error ' + first), { status: first });
  } }) });
  assert.equal((await resolve(404)).state.label, 'Closed');
  assert.equal(asked.splice(0).length, 2);
  assert.equal((await resolve(500)).state.label, 'Not read');
  assert.deepEqual(asked, ['user-calls/a1b2c3d4-gone.json']);
});
