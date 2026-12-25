// kits/errands.js: one record for everything a session needs a person's browser
// for. What breaks without these: an old mailbox record read as the wrong kind
// of errand; a run block the Stage would show with a machine or return route its
// method cannot use; a grade saying green on a partial read or an unmet
// expectation, which is the one line a person trusts before tapping; a signed
// result that cannot find its errand; a decline closed without its reason.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

const page = loadKit('errands'), { Errands: E } = page;

const RUN = { script: 'me/tools@main:ps/list.ps1', method: 'ise-f5', venue: 'work-machine', outputType: 'json' };

// Stub GH whose read methods return canned data; get() throws for a missing
// path so per-file error isolation can be exercised. `asked` holds what each
// client was made with.
const asked = [];
function makeGH({ tree, branches, files } = {}) {
  return class GH {
    constructor(conf) { asked.push(conf); }
    async req(p) {
      if (tree && p.startsWith('git/trees/')) return tree;
      throw new Error('unexpected req ' + p);
    }
    async branches() { return branches; }
    async get(p) {
      if (files && p in files) return files[p];
      const e = new Error('404'); e.status = 404; throw e;
    }
  };
}

test('pending lists request files with no same-named result', () => {
  assert.deepEqual(E.pending(['a.json', 'b.json', 'c.txt'], ['b.json']), ['a.json']);
});

test('normalize reads the older mailbox shapes as errands', () => {
  const ask = E.normalize({ id: 'a', kind: 'ask', note: 'the files\nfrom the laptop', dest: 'me/r:dump', task: 'me/h:t.md' });
  assert.equal(ask.action, '', 'an ask is the plain case: no action');
  assert.equal(ask.run, null, 'and no run block');
  assert.equal(ask.title, 'the files', 'the first line titles it when nothing else does');
  assert.equal(ask.for, 'me/h:t.md', 'task becomes for');
  assert.equal(E.normalize({ id: 't', kind: 'tree', repo: 'me/r', note: 'n' }).action, 'tree');
  assert.equal(E.normalize({ id: 'u', url: 'https://y.example/a' }).host, 'y.example', 'host falls out of the url');
  assert.equal(E.normalize(null), null);
});

test('normalize fills outputReturn, and a single machine, from the method registry', () => {
  const e = E.normalize({ id: 'x', note: 'n', dest: 'me/r:d', run: RUN });
  assert.equal(e.run.outputReturn, 'direct-to-clipboard');
  assert.equal(e.run.outputSigned, false, 'unsigned unless the record says true');
  const c = E.normalize({ id: 'c', note: 'n', dest: 'me/r:d',
    run: { script: 'me/r@main:c.html', method: 'device-link' } });
  assert.equal(c.run.venue, 'iphone', 'a method with one machine supplies it');
  assert.equal(c.run.outputReturn, 'self-filed');
  const two = E.normalize({ id: 'p', note: 'n', dest: 'me/r:d', run: { script: 'me/r@main:p.ps1', method: 'ise-f5' } });
  assert.equal(two.run.venue, '', 'a method with two machines does not pick one');
});

test('validate: a note on every errand, an action only for the Stage reads', () => {
  const v = (raw) => E.validate(E.normalize(raw));
  assert.equal(v({ id: 'x', action: 'fetch', repo: 'me/r', paths: ['a'], note: 'n' }).ok, true);
  assert.equal(v({ id: 'x', action: 'fetch', repo: 'me/r', note: 'n' }).ok, false, 'fetch needs paths');
  assert.equal(v({ id: 'x', action: 'tree', repo: 'r', note: 'n' }).ok, false, 'a read needs owner/name');
  assert.equal(v({ id: 'x', action: 'tree', repo: 'me/r' }).ok, false, 'a read needs its note too');
  assert.equal(v({ id: 'x', note: 'n', dest: 'me/r:d' }).ok, true, 'the plain case');
  assert.equal(v({ id: 'x', note: ' ', dest: 'me/r:d' }).ok, false);
  assert.equal(v({ id: 'x', action: 'courier', note: 'n', dest: 'me/r:d' }).ok, false, 'an unknown action is refused, not guessed');
  assert.equal(v({ id: 'x', note: 'n', dest: 'me/r:d', purpose: 'trial' }).ok, false, 'purpose is a closed set');
  assert.equal(v({ id: 'x', note: 'n', dest: 'me/r:d', purpose: 'get-data' }).ok, true);
  assert.equal(v({ note: 'n', dest: 'me/r:d' }).ok, false, 'an errand needs an id');
});

test('validate refuses a run its method cannot perform', () => {
  const v = (run, extra = {}) => E.validate(E.normalize({ id: 'x', note: 'n', dest: 'me/r:d', run, ...extra }));
  assert.equal(v(RUN).ok, true);
  assert.match(v({ ...RUN, venue: 'browser' }).error, /ise-f5 runs on lenovo or work-machine/);
  assert.match(v({ ...RUN, outputReturn: 'courier-message' }).error, /returns by direct-to-clipboard/);
  assert.match(v({ ...RUN, script: 'ps/list.ps1' }).error, /owner\/repo@ref:path/);
  assert.match(v({ ...RUN, method: 'f5' }).error, /unknown run.method/);
  assert.match(v({ ...RUN, outputType: 'xml' }).error, /unknown run.outputType/);
  const courier = { script: 'me/r@main:c.js', method: 'courier-bookmark' };
  assert.match(v(courier).error, /url of its page/);
  assert.equal(v(courier, { url: 'https://x.example/' }).ok, true);
});

test('a lenovo-daemon errand, as errand_runner.py files it, is valid and needs no one', () => {
  const e = E.normalize({ id: 'daemon-2026-10-02-status-abc123', note: 'Check that the daemon is running', purpose: 'test-script',
    dest: 'mehrlander/web-tools-private@background:errands/results',
    run: { method: 'lenovo-daemon', venue: 'lenovo', op: 'status', args: {},
           script: 'mehrlander/web-tools-private@main:sessions/tools/errand_runner.py' } });
  assert.equal(E.validate(e).ok, true);
  assert.equal(e.run.outputReturn, 'self-filed', 'the daemon files its own result');
  const retired = E.normalize({ id: 'daemon-2026-10-02-status-old', note: 'Retired status check', purpose: 'test-script',
    dest: 'mehrlander/web-tools-private@background:errands/results',
    run: { method: 'laptop-daemon', venue: 'personal-laptop', op: 'status', args: {},
           script: 'mehrlander/web-tools-private@main:sessions/tools/errand_runner.py' } });
  assert.equal(E.validate(retired).ok, false, 'retired laptop-daemon method is rejected');
  assert.equal(E.validate(E.normalize({ id: 'd2', note: 'n', dest: 'me/r:d',
    run: { method: 'lenovo-daemon', venue: 'personal-laptop', script: 'me/r@main:x.py' } })).ok, false, 'retired personal-laptop venue is rejected');
  assert.equal(E.validate(E.normalize({ id: 'd', note: 'n', dest: 'me/r:d',
    run: { method: 'lenovo-daemon', venue: 'browser', script: 'me/r@main:x.py' } })).ok, false, 'lenovo only');
});

test('pingRequest files a lenovo-daemon ping the daemon and the Stage accept', () => {
  const r = E.pingRequest({ prompt: 'What rivers   feed the Columbia?', registry: 'me/reg',
                           now: '2026-10-02T17:00:00.123Z' });
  assert.match(r.id, /^daemon-2026-10-02-ping-[a-z0-9]+$/);
  assert.match(r.id, /^[a-z0-9][a-z0-9.-]{0,95}$/, "the daemon's id rule");
  assert.deepEqual(r.run.args, { prompt: 'What rivers   feed the Columbia?' }, 'the prompt goes as typed');
  assert.equal(r.title, 'Ping Gemini: What rivers feed the Columbia?');
  assert.equal(r.createdAt, '2026-10-02T17:00:00Z');
  assert.equal(r.dest, 'me/reg@background:errands/results', 'results land on the errand branch');
  assert.equal(E.validate(E.normalize(r)).ok, true);
});

test('pingNames keeps ping errands, newest day first, and pingStage reads where one stands', () => {
  const a = E.pingRequest({ prompt: 'x', now: '2026-10-01T10:00:00Z' }).id + '.json';
  const b = E.pingRequest({ prompt: 'y', now: '2026-10-02T10:00:00Z' }).id + '.json';
  const cli = 'daemon-2026-09-30-ping-a1b2c3.json';
  assert.deepEqual(E.pingNames([a, cli, 'daemon-2026-10-02-status-abc123.json', b, 'ask-other.json']), [b, a, cli]);
  assert.equal(E.pingStage(a, [], []), 'sent');
  assert.equal(E.pingStage(a, [a], []), 'thinking');
  assert.equal(E.pingStage(a, [a], [a]), 'answered');
});

test('resultState distinguishes interim, declined, failed and legacy terminal results', () => {
  assert.equal(E.resultState({ ok: true, data: { settled: false } }), 'reply');
  assert.equal(E.resultState({ ok: true, answered: false }), 'declined');
  assert.equal(E.resultState({ ok: true, answered: false, data: { settled: false } }), 'declined', 'a decline closes an unsettled reply');
  assert.equal(E.resultState({ ok: false, answered: false, data: { settled: false } }), 'failed', 'explicit failure takes precedence');
  assert.equal(E.resultState({ ok: true, answered: true, data: { settled: true } }), 'complete');
  assert.equal(E.resultState({ message: 'Legacy result' }), 'complete', 'older writers omit outcome flags');
  assert.equal(E.resultState({ ok: 'false', answered: 'false', data: { settled: 'false' } }), 'complete', 'strings do not impersonate boolean flags');
  for (const value of [null, undefined, false, 'unreadable', []]) assert.equal(E.resultState(value), null);
});

test('statusRequest files a status check the daemon and the Stage accept', () => {
  const r = E.statusRequest({ registry: 'me/reg', now: '2026-10-02T17:00:00Z' });
  assert.match(r.id, /^daemon-2026-10-02-status-[a-z0-9]+$/);
  assert.equal(r.run.op, 'status');
  assert.deepEqual(r.run.args, {});
  assert.equal(E.validate(E.normalize(r)).ok, true);
});

test('daemonHealth reads the daemon from what it leaves on main', () => {
  const now = '2026-10-02T12:00:00Z';
  const at = (m) => new Date(Date.parse(now) - m * 60000).toISOString();
  const H = (o) => E.daemonHealth({ now, ...o });
  assert.equal(H({}).level, 'unknown');
  assert.equal(H({ lastTopicsAt: at(6), lastRecordAt: at(8) }).level, 'up', 'topics after the last record');
  assert.equal(H({ lastTopicsAt: at(6) }).at, at(6));
  assert.equal(H({ lastTopicsAt: at(90) }).level, 'quiet', 'an hour of silence with nothing waiting');
  assert.equal(H({ lastTopicsAt: at(30), lastRecordAt: at(4) }).level, 'up', 'a fresh record is not yet late');
  const late = H({ lastTopicsAt: at(30), lastRecordAt: at(12) });
  assert.deepEqual([late.level, late.why, late.at], ['behind', 'topics', at(12)]);
  const ping = H({ lastTopicsAt: at(1), pings: [{ stage: 'sent', createdAt: at(7) }, { stage: 'sent', createdAt: at(2) }] });
  assert.deepEqual([ping.level, ping.why, ping.at], ['behind', 'ping', at(7)], 'the oldest waiting Ping');
  assert.equal(H({ lastTopicsAt: at(90), pings: [{ stage: 'answered', at: at(3) }] }).level, 'up', 'a reply counts');
  assert.equal(H({ lastTopicsAt: at(90), pings: [{ stage: 'answered', outcome: 'declined', at: at(1) }] }).level, 'quiet', 'a person cancelling is not daemon activity');
  assert.equal(H({ check: { createdAt: at(1) } }).level, 'checking');
  assert.equal(H({ check: { createdAt: at(6) } }).why, 'check', 'an unanswered check turns behind');
  assert.equal(H({ lastTopicsAt: at(200), check: { createdAt: at(2), closedAt: at(1) } }).level, 'up');
  assert.equal(H({ lastTopicsAt: at(90), check: { createdAt: at(2), closedAt: at(1), outcome: 'declined' } }).level, 'quiet', 'a cancelled status check does not establish daemon activity');
});

test('parseScript splits the address, and nothing else', () => {
  assert.deepEqual(E.parseScript('me/r@main:a/b.ps1'), { repo: 'me/r', ref: 'main', path: 'a/b.ps1' });
  assert.equal(E.parseScript('me/r:a.ps1'), null, 'the ref is required: the exact code');
});

test('withErrandId puts the id after # @file in PowerShell and first in JavaScript', () => {
  assert.equal(E.withErrandId('# @file ps/a.ps1\n$x = 1', 'ise-f5', 'e1'), "# @file ps/a.ps1\n$ErrandId = 'e1'\n$x = 1");
  assert.equal(E.withErrandId('$x = 1', 'ise-f5', 'e1'), "$ErrandId = 'e1'\n$x = 1", 'no @file line: first');
  assert.equal(E.withErrandId('copy(1)', 'console-enter', "e'2"), "const ErrandId = 'e2';\ncopy(1)", 'a quote cannot end the string');
});

test('a computer-use errand carries a prompt: filled from the registry, headed by its id', () => {
  const e = E.normalize({ id: 'e3', note: 'probe', dest: 'me/r:out',
    run: { script: 'me/r@main:errands/prompts/e3.md', method: 'computer-use' } });
  assert.equal(e.run.venue, 'lenovo', 'the one machine a computer-use agent runs on');
  assert.equal(e.run.outputReturn, 'report-pasted');
  assert.deepEqual(E.validate(e), { ok: true });
  assert.equal(E.withErrandId('Goal: probe.', 'computer-use', 'e3'), 'Errand: e3\n\nGoal: probe.',
    'a prompt gets a plain header, not a JavaScript or PowerShell assignment');
  assert.match(E.validate({ ...e, run: { ...e.run, venue: 'work-machine' } }).error, /runs on lenovo/);
});

test('a signed envelope is recognised, and its body becomes the staged file', () => {
  const env = { envelope: 'errand-result/1', errand: 'e1', script: 'ps/a.ps1', ranAt: 'T', venue: 'work-machine',
                outputType: 'json', body: { rows: 2 } };
  const got = E.envelope('  ' + JSON.stringify(env) + '\n');
  assert.equal(got.errand, 'e1');
  assert.deepEqual(E.envelopeFile(got), { name: 'e1.json', text: '{\n  "rows": 2\n}' });
  assert.equal(E.envelopeFile({ ...env, outputType: 'csv', body: 'a,b\n' }).name, 'e1.csv');
  assert.equal(E.envelope(JSON.stringify({ ...env, envelope: 'other/1' })), null);
  assert.equal(E.envelope(JSON.stringify({ ...env, errand: '' })), null, 'an envelope names its errand');
  assert.equal(E.envelope('{"envelope":"errand-result/1"'), null, 'a torn paste is ordinary text');
  assert.equal(E.envelope('just text'), null);
});

test('a read grades itself, and green means complete', () => {
  const fetch = E.normalize({ id: 'f', action: 'fetch', repo: 'me/r', paths: ['a', 'b'], note: 'n' });
  assert.equal(E.verdict(fetch, null).level, 'red');
  assert.equal(E.verdict(fetch, { ok: false, error: 'HTTP 401' }).text, 'HTTP 401');
  const part = { ok: true, data: { files: [{ path: 'a', ok: true }, { path: 'b', ok: false }] } };
  assert.equal(E.verdict(fetch, part).level, 'amber');
  assert.match(E.verdict(fetch, part).text, /missing b/);
  assert.equal(E.verdict(fetch, { ok: true, data: { files: [{ path: 'a', ok: true }, { path: 'b', ok: true }] } }).level, 'green');
  const tree = E.normalize({ id: 't', action: 'tree', repo: 'me/r', note: 'n' });
  assert.equal(E.verdict(tree, { ok: true, data: { truncated: true, entries: [{}] } }).level, 'amber', 'a truncated listing is not complete');
  assert.equal(E.verdict(tree, { ok: true, data: { truncated: false, entries: [{}, {}] } }).text, '2 entries listed');
  assert.equal(E.verdict(tree, { ok: true, data: { truncated: false, entries: [] } }).level, 'amber', 'an empty listing is not complete');
});

test('any other errand is graded against what is staged and what it expects', () => {
  const e = E.normalize({ id: 'c', note: 'n', dest: 'me/r:d',
    expect: { files: 1, names: ['*.md'], match: '^\\| \\d{4} \\|', min: 2 } });
  assert.equal(E.verdict(e, { files: [] }).level, 'red');
  const g1 = E.verdict(e, { files: [{ name: 'list.md', text: '| 2019 | a |\n' }] });
  assert.equal(g1.level, 'amber');
  assert.match(g1.text, /1 match for the expected pattern, wanted 2/);
  assert.equal(E.verdict(e, { files: [{ name: 'list.md', text: '| 2019 | a |\n| 2020 | b |\n' }] }).level, 'green');
  assert.match(E.verdict(e, { files: [{ name: 'x.txt', text: '| 2019 |\n| 2020 |' }] }).text, /no file matching \*\.md/);
  const plain = E.normalize({ id: 'p', note: 'n', dest: 'me/r:d' });
  assert.equal(E.verdict(plain, { files: [{ name: 'any', text: '' }] }).level, 'green', 'with no expect, one file is enough');
});

test('close records both outcomes as served, and refuses a bare decline', () => {
  const e = E.normalize({ id: 'x', note: 'n', dest: 'me/r:d', purpose: 'test-script' });
  assert.equal(E.close(e, { answered: false, message: '  ' }).ok, false);
  const no = E.close(e, { answered: false, message: 'not needed', now: 'T' });
  assert.deepEqual(no, { id: 'x', purpose: 'test-script', closedAt: 'T', ok: true, answered: false, message: 'not needed' });
  const yes = E.close(E.normalize({ id: 't', action: 'tree', repo: 'me/r', note: 'n' }),
    { answered: true, grade: { level: 'green', text: 'ok' }, data: { n: 1 }, now: 'T' });
  assert.equal(yes.action, 'tree');
  assert.equal(yes.verdict.level, 'green');
  assert.deepEqual(yes.data, { n: 1 });
});

test('fulfill performs each read against the token, and never throws', async () => {
  const read = (raw, gh) => E.fulfill(E.normalize({ id: '1', note: 'n', repo: 'o/r', ...raw }), { GH: makeGH(gh), token: 't', now: 'T' });
  const tree = await read({ action: 'tree' }, { tree: { truncated: false, tree: [{ path: 'a.js', type: 'blob', size: 10, sha: 's1' }] } });
  assert.equal(tree.data.entries[0].path, 'a.js');
  assert.deepEqual(asked.at(-1), { token: 't', repo: 'o/r', ref: 'main' });
  const down = await read({ action: 'tree' }, {});
  assert.deepEqual([down.ok, down.error], [false, 'unexpected req git/trees/main?recursive=1'], 'a read that fails is an answer');
  const br = await read({ action: 'branches' }, { branches: [{ name: 'main', commit: { sha: 'abc' } }] });
  assert.deepEqual(br.data.branches, [{ name: 'main', sha: 'abc' }]);
  const names = Array.from({ length: 230 }, (_, i) => ({ name: 'b' + i, commit: { sha: 's' + i } }));
  // own way: a client that pages, as the stub above does not
  class Paged { async branches(per, at) { return names.slice((at - 1) * per, at * per); } }
  const jobs = [];
  page.__job = (name, o, fn) => { jobs.push(name); return fn(); };
  const all = await E.fulfill(E.normalize({ id: 'many', note: 'n', repo: 'o/r', action: 'branches' }), { GH: Paged, now: 'T' });
  delete page.__job;
  assert.equal(all.data.branches.length, 230, 'every page of a long list');
  assert.deepEqual(jobs, ['Errand: many']);
  const f = await read({ action: 'fetch', paths: ['a.js', 'missing.js'] }, { files: { 'a.js': { size: 3, text: 'hi\n' } } });
  assert.equal(f.data.files[0].text, 'hi\n');
  assert.equal(f.data.files[1].ok, false, 'one missing file does not sink the rest');
  assert.equal((await read({ action: 'fetch' }, {})).ok, false, 'a bad request is refused before the network');
  assert.equal((await read({}, {})).ok, false, 'a plain errand is not a read');
});

// A method that runs in a browser page names no machine, so its errand need
// not name one, and one that names a machine is held to its method's list.
test('a browser method takes no machine; a machine method takes only its own', () => {
  const v = (run, extra = {}) => E.validate(E.normalize({ id: 'x', note: 'n', dest: 'me/r:d', run, ...extra }));
  assert.deepEqual([...E.METHODS['console-enter'].machines], []);
  assert.equal(v({ script: 'me/r@main:c.js', method: 'console-enter' }).ok, true);
  assert.equal(E.normalize({ id: 'x', note: 'n', dest: 'me/r:d', run: { script: 'me/r@main:c.js', method: 'console-enter' } }).run.venue, '');
  assert.match(v({ script: 'me/r@main:p.ps1', method: 'ise-f5', venue: 'iphone' }).error, /ise-f5 runs on lenovo or work-machine/);
});

// step-form: a person fills pages/shortcut-errand.html, and the page files the
// result. What breaks without these: a request with no steps or a repeated step
// id reaching the form; a grade saying green when a step was left unmarked; the
// Stage linking the form without the branch bundle it runs.
const STEP_RUN = { script: 'mehrlander/web-tools@main:pages/shortcut-errand.html', method: 'step-form',
                   venue: 'iphone', outputReturn: 'self-filed' };
const stepErrand = (steps) => E.normalize({ id: 'steps-1', note: 'Try two shortcuts', run: STEP_RUN,
  dest: 'me/reg@background:errands/results', steps });

test('a step-form errand needs steps, each with an id and something to do', () => {
  assert.ok(E.validate(stepErrand([{ id: 'a', title: 'Run A', action: 'shortcuts://run-shortcut?name=A' }])).ok);
  assert.match(E.validate(stepErrand([])).error, /needs steps/);
  assert.match(E.validate(stepErrand([{ title: 'no id' }])).error, /needs an id/);
  assert.match(E.validate(stepErrand([{ id: 'a', title: 'x' }, { id: 'a', title: 'y' }])).error, /repeat/);
  assert.match(E.validate(stepErrand([{ id: 'a' }])).error, /title or an action/);
});

test('the steps grade is green only when every step went as expected', () => {
  const steps = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(E.stepsVerdict(steps, { a: { matched: 'yes' }, b: { matched: 'yes' }, c: { matched: 'yes' } }).level, 'green');
  const v = E.stepsVerdict(steps, { a: { matched: 'yes' }, b: { matched: 'no' } });
  assert.equal(v.level, 'amber');
  assert.equal(v.text, '1 of 3 as expected; not as expected: b; unmarked: c');
  assert.equal(E.stepsVerdict([], {}).level, 'red');
});

test('the form link carries the errand id and the opener\'s ref; a request url wins', () => {
  assert.equal(E.formUrl({ id: 'steps-1' }), 'https://mehrlander.github.io/web-tools/pages/shortcut-errand.html?errand=steps-1');
  assert.equal(E.formUrl({ id: 'steps-1' }, { use: 'claude/x' }),
    'https://mehrlander.github.io/web-tools/pages/toss-render.html?top&gh=mehrlander/web-tools@claude/x:pages/shortcut-errand.html&errand=steps-1');
  assert.equal(E.formUrl({ id: 'steps-1', url: 'https://example.com/f' }), 'https://example.com/f');
});
