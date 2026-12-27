// node/render/route-audit.mjs: the arithmetic of the route audit, kept apart
// from the browser, and cdn.mjs's siblingRoot, which lets a render on the
// Lenovo (web-tools/main beside web-tools-private/main) read its siblings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseCsv, routeTargets, offRoute, hostClass, traffic, inputStats, processing, summarize, machineToken, liveMode, SAMPLES } from '../render/route-audit.mjs';
import { siblingRoot } from '../render/cdn.mjs';
import { repoRoot } from '../repo-root.mjs';

test('every route in docs/app-routes.csv resolves to a query, placeholders by their sample', () => {
  const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'app-routes.csv'), 'utf8'));
  const t = routeTargets(rows);
  assert.equal(t.length, rows.length);
  assert.deepEqual(t.filter(x => x.error), []);
  for (const x of t) assert.doesNotMatch(x.query, /[<>[\]|]/, x.key);
  assert.equal(t.find(x => x.key === 'shell').query, '', 'the shell renders as the bare app');
  assert.equal(t.find(x => x.key === 'pages').query, 'view=pages');
  assert.deepEqual(t.filter(x => x.sample).map(x => x.key).sort(), ['app', 'landing', 'program', 'project'], 'each route that opens on something has a sample');
  for (const k of Object.keys(SAMPLES)) assert.ok(rows.some(r => r.key === k), `sample ${k} names a route that exists`);
});

test('a placeholder with no sample is an error, optional parts are dropped, the first form is kept', () => {
  const t = routeTargets([
    { key: 'a', address: '?view=a&x=<x>' },
    { key: 'b', address: '?view=b[&area=<area>]' },
    { key: 'c', address: '?view=c | ?other' },
  ], {});
  assert.match(t[0].error, /placeholder/);
  assert.equal(t[1].query, 'view=b');
  assert.equal(t[2].query, 'view=c');
});

test('a load is off its route when the app ended on its token view and the route asked for another', () => {
  assert.equal(offRoute('view=pages', 'here'), true);
  assert.equal(offRoute('', 'here'), true);
  assert.equal(offRoute('view=here', 'here'), false);
  assert.equal(offRoute('view=context', 'docs'), false, 'an address alias is not off its route');
});

test('the CSV reader keeps quoted commas, doubled quotes and newlines', () => {
  assert.deepEqual(parseCsv('k,v\r\na,"x, ""y""\nz"\n'), [{ k: 'a', v: 'x, "y"\nz' }]);
});

test('traffic splits requests by host and API calls by how each was answered', () => {
  const o = 'http://127.0.0.1:9';
  const t = traffic([
    { url: o + '/dist/app.js', kind: 'local', bytes: 100 },
    { url: 'https://unpkg.com/alpinejs', kind: 'fulfill', bytes: 10 },
    { url: 'https://api.github.com/repos/a/b/contents/x', kind: 'fulfill', bytes: 5 },
    { url: 'https://api.github.com/user', kind: 'live', status: 200, bytes: 2 },
    { url: 'https://api.github.com/user/repos', kind: 'continue', status: 404, bytes: 1 },
    { url: 'https://api.github.com/x', kind: 'budget' },
    { url: 'https://api.github.com/search/code?q=a', kind: 'refused', status: 403 },
    { url: 'https://mehrlander.github.io/web-tools/lib/entry.js', kind: 'fulfill', bytes: 3 },
  ], o);
  assert.equal(t.requests, 8);
  assert.equal(t.bytes, 121);
  assert.deepEqual(t.api, { calls: 5, local: 1, live: 2, refused: 1, blocked: 1, liveStatus: { 200: 1, 404: 1 }, refusedPaths: ['403 /search/code'] });
  assert.deepEqual(t.byHost.loopback, { requests: 1, bytes: 100 });
  assert.equal(hostClass('https://raw.githubusercontent.com/x', o), 'own');
  assert.equal(hostClass('https://example.com/x', o), 'other');
});

test('processing counts long frames past 50 ms and their blocking time; input delay is the worst and median', () => {
  const p = processing({ frameType: 'long-animation-frame', frames: [{ start: 1, dur: 120 }, { start: 2, dur: 40 }, { start: 3, dur: 70 }],
    marks: { settled: 900 }, inputAtLoad: [{ delay: 90 }, { delay: 4 }, { delay: 10 }], inputSettled: [] },
    { ScriptDuration: 0.3214, RecalcStyleDuration: 0.05 });
  assert.equal(p.longFrames, 2);
  assert.equal(p.blockingMs, 90);
  assert.equal(p.worstFrameMs, 120);
  assert.equal(p.scriptMs, 321);
  assert.equal(p.styleMs, 50);
  assert.equal(p.layoutMs, null);
  assert.deepEqual(p.inputAtLoad, { probes: 3, worstDelayMs: 90, medianDelayMs: 10 });
  assert.deepEqual(inputStats([]), { probes: 0, worstDelayMs: null, medianDelayMs: null });
  assert.equal(processing({ frameType: null, frames: [] }, {}).longFrames, null, 'no entry type: not measured, not zero');
});

test('the summary gives each width a median and the three heaviest routes per figure, skipping failures', () => {
  const r = (key, width, elements) => ({ key, width, dom: { elements } });
  const s = summarize([r('a', 'desktop', 10), r('b', 'desktop', 30), r('c', 'desktop', 20), r('d', 'desktop', 5),
    { key: 'e', width: 'desktop', dom: { elements: 99 }, error: 'x' }, r('a', 'phone', 7)]);
  assert.deepEqual(s.desktop.elements, { median: 15, heaviest: [['b', 30], ['c', 20], ['a', 10]] });
  assert.deepEqual(s.phone.elements, { median: 7, heaviest: [['a', 7]] });
  assert.deepEqual(s.desktop.bytes, { median: null, heaviest: [] });
});

test('the machine token comes from GH_TOKEN, GITHUB_TOKEN, then gh; live mode auto takes the proxy, then a token, then off', () => {
  const none = () => ({ status: 1, stdout: '' });
  assert.deepEqual(machineToken({ GH_TOKEN: ' a ' }, none), { token: 'a', from: 'GH_TOKEN' });
  assert.deepEqual(machineToken({ GITHUB_TOKEN: 'b' }, none), { token: 'b', from: 'GITHUB_TOKEN' });
  assert.deepEqual(machineToken({}, () => ({ status: 0, stdout: 'c\n' })), { token: 'c', from: 'gh auth token' });
  const gh = () => ({ status: 0, stdout: 'c' });
  assert.equal(machineToken({ GITHUB_TOKEN: 'b', GH_TOKEN: 'a' }, gh).token, 'a');
  assert.equal(machineToken({ GITHUB_TOKEN: 'b' }, gh).token, 'b');
  assert.equal(machineToken({}, none), null);
  assert.equal(liveMode('off'), 'off');
  assert.equal(liveMode('auto', { env: { HTTPS_PROXY: 'x' }, ca: repoRoot, token: () => ({ token: 't' }) }), 'proxy');
  assert.equal(liveMode('auto', { env: {}, token: () => ({ token: 't' }) }), 'token');
  assert.equal(liveMode('auto', { env: { HTTPS_PROXY: 'x' }, ca: '/no/such/file', token: () => null }), 'off');
});

test('siblingRoot finds a sibling beside the checkout, or in the Lenovo layout <repo>/main', () => {
  const box = mkdtempSync(path.join(tmpdir(), 'sibroot-'));
  try {
    const mk = (...p) => { const d = path.join(box, ...p); mkdirSync(path.join(d, '.git'), { recursive: true }); return d; };
    const flat = mk('flat', 'web-tools'), flatSib = mk('flat', 'web-tools-private');
    assert.equal(siblingRoot(flat, 'web-tools-private'), flatSib);
    const lenovo = mk('lenovo', 'web-tools', 'main'), lenovoSib = mk('lenovo', 'web-tools-private', 'main');
    assert.equal(siblingRoot(lenovo, 'web-tools-private'), lenovoSib);
    const tree = mk('lenovo', 'web-tools', 'worktrees', 'trial');
    assert.equal(siblingRoot(tree, 'web-tools-private'), lenovoSib, 'a linked worktree reads the same sibling');
    assert.equal(siblingRoot(lenovo, 'absent'), path.join(box, 'lenovo', 'web-tools', 'absent'), 'a miss returns the beside path');
  } finally { rmSync(box, { recursive: true, force: true }); }
});
