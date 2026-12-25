// alpineComponents/session-brief.js — a session page address naming a user
// call, `#user-call=<slug>`, goes to the app's Calls view at that call. The
// page answered calls in a deck of its own until 2026-12-02; the Calls view is
// the one place a call is answered now, and links handed over in chat before
// then still land.
//
// Driven over a fake GH holding one session with a pick and a decision. jsdom does not navigate, so where the page left for is read from
// the component (_leftFor), beside the location.replace that jsdom ignores.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, captureAlpineErrors } from './bootstrap.mjs';

const STORE = 'me/private', APP = 'https://mehrlander.github.io/web-tools/app/';
const record = {
  schema: 4, short: 'c0ffee01', day: '2026-11-09', started: '2026-11-09T10:00:00Z', ended: '2026-11-09T12:00:00Z',
  repos: [], exchanges: 1, prompts: [{ at: '2026-11-09T10:00:00Z', text: 'ask' }], replies: [{ at: '2026-11-09T11:00:00Z', text: 'reply' }], calls: [],
};
const call = (slug, kind) => ({ id: 'c0ffee01-' + slug, session: 'c0ffee01', slug, kind, question: slug + '?', created: '2026-11-09T11:00:00Z', status: 'open' });
const CALLS = Object.fromEntries([call('readme', 'pick'), call('size', 'decision')].map((c) => ['user-calls/' + c.id + '.json', c]));
class FakeGH {
  constructor(conf = {}) { this.repo = conf.repo || ''; }
  async get(p) {
    if (p in CALLS && this.repo === STORE) return { text: JSON.stringify(CALLS[p]) };
    throw Object.assign(new Error('404'), { status: 404 });
  }
  async req(p) {
    if (p.startsWith('contents/user-calls')) {
      if (this.repo !== STORE) throw Object.assign(new Error('404'), { status: 404 });
      const dir = p.split('?')[0].slice('contents/'.length);
      return Object.keys(CALLS).filter((f) => f.slice(0, f.lastIndexOf('/')) === dir)
        .map((f) => ({ name: f.split('/').pop(), path: f, type: 'file' }));
    }
    return { tree: [] };
  }
  static FRESH = { cache: 'no-store' };
}

const { window, problems } = makeWindow({ url: 'https://localhost/pages/session.html#id=c0ffee01&user-call=size',
  html: `<!doctype html><html><body></body></html>` });
window.GH = FakeGH;
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
window.claudeMark = { svg: () => '<svg></svg>' };
window.sessionRender = { describe: (r) => ({ title: r.short, subtitle: '' }), turns: (r) => r.replies || [], groups: (t) => t.map((x) => [x]),
                         open: async () => ({ close(){} }) };
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };
window.chatRender = { block: () => window.document.createElement('pre') };
window.swipeDeck = { top: () => null, open: () => ({ close(){} }) };
window.__slide = { id: 'c0ffee01', repo: STORE, record };

const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
captureAlpineErrors(Alpine);
window.Alpine = Alpine;
for (const k of ['lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js']) {
  new window.Function('window', readFileSync(path.join(repoRoot, k), 'utf8'))(window);
}
for (const p of ['lib/alpine-bundle.js', 'lib/kits/session-record.js', 'lib/alpineComponents/session-brief.js']) {
  new window.Function(readFileSync(path.join(repoRoot, p), 'utf8'))();
}
Alpine.start();
const mounts = [];
const went = () => mounts.map((d) => d()._leftFor).filter(Boolean);
const until = async (ok) => { for (let i = 0; i < 80 && !ok(); i++) await tick(2); return ok(); };
const mountAt = (hash, opts = {}) => {
  window.location.hash = hash;
  const el = window.document.createElement('div');
  window.__mount = { ...window.__slide, ...opts };
  el.setAttribute('x-data', 'sessionBrief(window.__mount)');
  window.document.body.append(el);
  Alpine.initTree(el);
  const d = () => Alpine.$data(el);
  mounts.push(d);
  return d;
};

test('an address naming a call goes to the Calls view on its tab, at the call, holding the session', async () => {
  const d = mountAt('id=c0ffee01&user-call=size');
  assert.ok(await until(() => went().length > 0), 'the page leaves');
  assert.equal(d().calls.length, 2);
  assert.deepEqual(went(), [APP + '?view=calls&tab=decision&item=c0ffee01-size&session=c0ffee01']);
});

test('the name may be the whole id or the older `call` key', async () => {
  const d = mountAt('id=c0ffee01&call=c0ffee01-readme');
  assert.ok(await until(() => !!d()._leftFor));
  assert.deepEqual([d()._leftFor], [APP + '?view=calls&tab=other&item=c0ffee01-readme&session=c0ffee01']);
});

test('a call the store no longer holds still goes to the view, which picks its tab', async () => {
  const d = mountAt('id=c0ffee01&user-call=gone');
  assert.ok(await until(() => !!d()._leftFor));
  assert.deepEqual([d()._leftFor], [APP + '?view=calls&item=c0ffee01-gone&session=c0ffee01']);
});

test('a lent slide, as the app mounts one, and an address naming no call stay', async () => {
  const lent = mountAt('id=c0ffee01&user-call=size', { lent: true, framed: true });
  await until(() => lent().calls.length === 2);   // while the address still names the call
  const plain = mountAt('id=c0ffee01');
  await until(() => lent().calls.length === 2 && plain().calls.length === 2);
  await tick(10);
  assert.deepEqual([lent()._leftFor, plain()._leftFor], ['', '']);
});

// jsdom says, once a redirect, that it does not navigate; nothing else is said.
test('mounting is quiet', () => assert.deepEqual(problems.filter(([, m]) => !/^Not implemented: navigation/.test(m)), []));
