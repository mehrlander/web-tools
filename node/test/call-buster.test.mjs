// skills/user-calls/call_buster.py: the sweep over open user calls and errands
// that proposes which ones evidence already settles. Each check runs against a
// fake reader, so the test needs no network and no store.
//
// What can go wrong is a check that proposes closing an item the evidence does
// not settle (a false positive the owner then has to catch), or a sweep that
// stops on one unreadable item instead of marking it not checked.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const SCRIPT = 'skills/user-calls/call_buster.py';
const HARNESS = `
import datetime
class Fake:
    def calls(self): return {c["id"]: c for c in args.get("store", [])}
    def call(self, cid): return self.calls().get(cid)
    def call_link(self, cid): return "call:" + cid
    def pr(self, o, r, n):
        v = args.get("prs", {}).get(f"{o}/{r}#{n}")
        if v == "fail": raise m.ReadFailed("no access")
        return v
    def errand_link(self, eid, result=False): return ("result:" if result else "errand:") + eid
    def request_title(self, eid): return args.get("titles", {}).get(eid, "")
    def closed_errands(self): return args.get("closed", [])
    def cited_on_main(self, eid): return args.get("cited", {}).get(eid, [])
    def captured_urls(self): return args.get("captured", {})

now = datetime.datetime(2026, 12, 3, tzinfo=datetime.timezone.utc)
calls = [c for c in args.get("store", []) if c.get("status") == "open"]
rows = m.sweep(calls, args.get("errands", []), Fake(), now)
{r["item"]: {"verdict": r["verdict"], "pattern": (r["best"] or {}).get("pattern"), "read": (r["best"] or {}).get("read")} for r in rows}`;

const sweep = (args) => py(SCRIPT, HARNESS, { args });

const call = (id, extra) => ({ id, status: 'open', kind: 'decision', created: '2026-11-01T00:00:00+00:00', question: id, ...extra });
test('a call that depends on another call folds into it, or clears when it is answered', () => {
  const out = sweep({
    store: [
      call('bbbbbbbb-parent-open', {}),
      call('bbbbbbbb-parent-taken', { status: 'closed', closed: { answer: 'Approved' } }),
      call('bbbbbbbb-parent-gone', { status: 'closed', closed: { answer: 'Withdrawn' } }),
      call('cccccccc-a', { depends_on: ['bbbbbbbb-parent-open'] }),
      call('cccccccc-b', { depends_on: ['bbbbbbbb-parent-taken'] }),
      call('cccccccc-c', { depends_on: ['bbbbbbbb-parent-gone'] }),
    ],
  });
  assert.equal(out['cccccccc-a'].pattern, 'consequence of another call');
  assert.equal(out['cccccccc-a'].verdict, 'reducible');
  assert.equal(out['cccccccc-b'].pattern, 'blocker cleared');
  assert.deepEqual(out['cccccccc-c'], { verdict: 'dissolvable', pattern: 'consequence of another call', read: true });
});

test('a pick whose pull request merged weeks ago defaults to keeping what shipped', () => {
  const merged = { state: 'closed', merged: true, merged_at: '2026-11-09T00:00:00Z', url: 'pr' };
  const out = sweep({
    store: [call('eeeeeeee-pick', { kind: 'pick', pr: 'o/r#1' }),
      call('eeeeeeee-fresh', { kind: 'pick', pr: 'o/r#1', created: '2026-12-01T00:00:00+00:00' }),
      call('eeeeeeee-unmerged', { kind: 'pick', pr: 'o/r#2' })],
    prs: { 'o/r#1': merged, 'o/r#2': { state: 'open', merged: false, merged_at: '', url: 'pr' } },
  });
  assert.deepEqual(out['eeeeeeee-pick'], { verdict: 'reducible', pattern: 'shipped without the answer', read: false });
  assert.equal(out['eeeeeeee-fresh'].verdict, "owner's");
  assert.equal(out['eeeeeeee-unmerged'].verdict, "owner's", 'nothing shipped yet');
});

test('the live reader finds a closed parent call in closed/, read on demand', () => {
  // World.call: the open calls come from the live folder; a parent that is
  // not there is read through the store, which falls back to closed/.
  const got = py(SCRIPT, `
reads = []
class Store:
    path = "user-calls"
    def calls(self): return {"aaaaaaaa-open": json.dumps({"id": "aaaaaaaa-open", "status": "open"})}
    def read(self, name):
        reads.append(name)
        return json.dumps({"id": "bbbbbbbb-shut", "status": "closed"}) if name == "bbbbbbbb-shut.json" else None
w = m.World(Store(), "o/r")
[w.call("aaaaaaaa-open")["status"], w.call("bbbbbbbb-shut")["status"], w.call("cccccccc-none"), reads]`);
  assert.deepEqual(got, ['open', 'closed', null, ['bbbbbbbb-shut.json', 'cccccccc-none.json']]);
});

test('a failed read marks the item not checked and the sweep goes on', () => {
  const out = sweep({
    store: [call('ffffffff-x', { pr: 'o/private#2' }), call('ffffffff-y', {})],
    prs: { 'o/private#2': 'fail' },
  });
  assert.equal(out['ffffffff-x'].verdict, 'not checked');
  assert.equal(out['ffffffff-y'].verdict, "owner's");
});

const news = (id, at, source, reason, url) => ({
  id, createdAt: at, purpose: 'get-data', for: 'scheduled/news-capture', title: 'Capture',
  run: { args: { prompt: `Header:\n\n- **T** (\`${source}\`)\n  - URL: ${url}\n  - Reason: ${reason}\n` } },
});

test('news errands with one source and reason fold into the oldest; captured URLs are done', () => {
  const out = sweep({
    errands: [
      news('codex-1', '2026-11-23', 'std', 'HTTP 403', 'https://s/a'),
      news('codex-2', '2026-11-24', 'std', 'HTTP 403', 'https://s/b'),
      news('codex-3', '2026-11-25', 'std', 'timeout', 'https://s/c'),
      news('codex-4', '2026-11-26', 'other', 'HTTP 403', 'https://o/d/?utm=x'),
    ],
    captured: { 'https://o/d': 'capture-file' },
  });
  assert.equal(out['codex-1'].verdict, "owner's");
  assert.deepEqual(out['codex-2'], { verdict: 'reducible', pattern: 'recurring duplicate', read: false });
  assert.equal(out['codex-3'].verdict, "owner's");
  assert.deepEqual(out['codex-4'], { verdict: 'dissolvable', pattern: 'done, not recorded', read: false });
});

test('a declined sibling overtakes an errand only when it names that errand\'s own subject', () => {
  const declined = { id: 'test-2026-09-26-routes', purpose: 'test-script', answered: false, closedAt: '2026-10-15',
    message: 'Declined: the decision moved. The general bookmarklet is now the courier; three routes measured.' };
  const out = sweep({
    errands: [
      { id: 'test-2026-09-24-courier', purpose: 'test-script', title: 'Test: the courier popup' },
      { id: 'test-2026-09-24-signed', purpose: 'test-script', title: 'Test: a signed result routes itself' },
    ],
    closed: [declined],
    titles: { 'test-2026-09-26-routes': 'Test: which bookmarklet routes mount' },
  });
  assert.deepEqual(out['test-2026-09-24-courier'], { verdict: 'dissolvable', pattern: 'overtaken', read: true });
  // "routes" is the declined errand's own subject, not evidence about this one
  assert.equal(out['test-2026-09-24-signed'].verdict, "owner's");
});

test('an old call over a list, a request for a credential, and an errand cited on main are proposed for a reading', () => {
  const out = sweep({
    store: [
      call('dddddddd-list', { materials: ['a', 'b', 'c'] }),
      call('dddddddd-short', { materials: ['a', 'b'] }),
      call('dddddddd-key', { question: 'Give the script an API key?', created: '2026-12-02T00:00:00+00:00' }),
    ],
    errands: [{ id: 'codex-cited', title: 'Look it up' }, { id: 'codex-uncited', title: 'Look that up' }],
    cited: { 'codex-cited': ['docs/a.md'] },
  });
  assert.deepEqual(out['dddddddd-list'], { verdict: 'reducible', pattern: 'partly answered by later work', read: true });
  assert.equal(out['dddddddd-short'].verdict, "owner's");
  assert.deepEqual(out['dddddddd-key'], { verdict: 'reducible', pattern: 'an existing resource already serves', read: true });
  assert.deepEqual(out['codex-cited'], { verdict: 'dissolvable', pattern: 'done, not recorded', read: true });
  assert.equal(out['codex-uncited'].verdict, "owner's");
});

test('an address with another query is another page, and one with a tracking word is the same', () => {
  const at = (id, url) => news(id, '2026-11-26', id, 'HTTP 403', url);
  const out = sweep({ captured: { 'https://v/watch?v=AAAA': 'capture-file' }, errands: [
    at('other', 'https://v/watch?v=ZZZZ'), at('same', 'https://v/watch?v=AAAA&utm_source=mail#t=1'), at('case', 'https://v/watch?v=aaaa')] });
  assert.deepEqual([out.other.verdict, out.same.verdict, out.case.verdict], ["owner's", 'dissolvable', "owner's"]);
});

test('without gh, without the errands or with one that does not parse, the sweep goes on over the rest', () => {
  const open = (id, extra) => JSON.stringify({ schema: 'user-call/1', id, status: 'open', kind: 'decision', created: '2026-11-01T00:00:00+00:00', question: id, ...extra });
  const store = scratchRepo({ origin: true, at: path.join(scratch('buster-'), 'store'), files: { '.web-tools.json': { 'user-calls': 'user-calls' },
    'user-calls/ffffffff-x.json': open('ffffffff-x', { pr: 'o/r#2' }), 'captures/a.json': '{\n  "url": "https://s/a",\n  "body": {}\n}\n' } });
  const PATH = path.join(scratch('bin-'), 'bin');
  spawnSync('sh', ['-c', `mkdir -p ${PATH}; for c in git python3; do ln -s "$(command -v $c)" ${PATH}/$c; done`]);
  const run = () => spawnSync('python3', [path.join(repoRoot, SCRIPT), '--store', path.join(store.dir, 'user-calls')],
    { encoding: 'utf8', cwd: store.dir, env: { ...GIT_ENV, PATH } });
  const none = run();
  assert.equal(none.status, 0, none.stderr);
  assert.match(none.stderr, /^errands not read: git fetch -q: /);
  assert.match(none.stdout, /NOT CHECKED {2}ffffffff-x [\s\S]*gh api repos\/o\/r\/pulls\/2: [^\n]*'gh'/);
  store.git('checkout', '-q', '-b', 'background');
  store.commit('errands', { 'errands/requests/bad.json': '{"cut', 'errands/requests/good.json': news('good', '2026-11-23', 'std', 'HTTP 403', 'https://s/a') });
  store.git('push', '-q', 'origin', 'background');
  const some = run();
  assert.equal(some.status, 0, some.stderr);
  assert.match(some.stdout, /NOT CHECKED {2}bad [\s\S]*the request does not parse/);
  assert.match(some.stdout, /DISSOLVABLE {2}good [\s\S]*captures\/a\.json/);
});
