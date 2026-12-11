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

const SCRIPT = path.join(repoRoot, 'skills', 'user-calls', 'call_buster.py');
const HARNESS = `import importlib.util, json, sys, datetime
spec = importlib.util.spec_from_file_location("call_buster", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
fx = json.loads(sys.argv[2])
# Exercise Windows path semantics even when this test runs on a Linux runner.
if fx.get("windowsPaths"):
    import ntpath
    m.os.path = ntpath

class Fake:
    def calls(self): return {c["id"]: c for c in fx.get("store", [])}
    def call(self, cid): return self.calls().get(cid)
    def call_link(self, cid): return "call:" + cid
    def pr(self, o, r, n):
        v = fx.get("prs", {}).get(f"{o}/{r}#{n}")
        if v == "fail": raise m.ReadFailed("no access")
        return v
    def branch_exists(self, o, r, b): return b not in fx.get("gone", [])
    def file(self, o, r, ref, p): return fx.get("files", {}).get(f"{o}/{r}@{ref}:{p}")
    def path_exists(self, o, r, ref, p): return f"{o}/{r}@{ref}:{p}" in fx.get("files", {})
    def blob_link(self, o, r, ref, p): return f"blob:{o}/{r}@{ref}:{p}"
    def tree_link(self, o, r, ref): return f"tree:{o}/{r}@{ref}"
    def errand_link(self, eid, result=False): return ("result:" if result else "errand:") + eid
    def request_title(self, eid): return fx.get("titles", {}).get(eid, "")
    def closed_errands(self): return fx.get("closed", [])
    def cited_on_main(self, eid): return fx.get("cited", {}).get(eid, [])
    def captured_urls(self): return fx.get("captured", {})

now = datetime.datetime(2026, 12, 3, tzinfo=datetime.timezone.utc)
calls = [c for c in fx.get("store", []) if c.get("status") == "open"]
rows = m.sweep(calls, fx.get("errands", []), Fake(), now)
print(json.dumps({r["item"]: {"verdict": r["verdict"], "pattern": (r["best"] or {}).get("pattern"),
                              "read": (r["best"] or {}).get("read")} for r in rows}))`;

const sweep = (fx) => {
  const r = spawnSync('python3', ['-B', '-c', HARNESS, SCRIPT, JSON.stringify(fx)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

const call = (id, extra) => ({ id, status: 'open', kind: 'decision', created: '2026-11-01T00:00:00+00:00', question: id, ...extra });
const doc = (id, edits, extra) => call(id, { kind: 'documentation', file: 'o/r@docs/x:docs/a.md', base: 'main', edits, ...extra });

test('a documentation call whose edits all read on main is done, not recorded', () => {
  const out = sweep({
    store: [doc('aaaaaaaa-done', [{ from: 'old one', to: 'new one' }, { from: 'old two', to: 'new two' }]),
      doc('aaaaaaaa-half', [{ from: 'old one', to: 'new one' }, { from: 'old three', to: 'new three' }]),
      doc('aaaaaaaa-none', [{ from: 'old one', to: 'never' }])],
    files: { 'o/r@main:docs/a.md': 'intro\nnew one\nnew two\nold three\n' },
  });
  assert.deepEqual(out['aaaaaaaa-done'], { verdict: 'dissolvable', pattern: 'done, not recorded', read: false });
  assert.deepEqual(out['aaaaaaaa-half'], { verdict: 'reducible', pattern: 'done, not recorded', read: false });
  // old text gone, new text absent: main moved under the call, a reader decides
  assert.deepEqual(out['aaaaaaaa-none'], { verdict: 'reducible', pattern: 'overtaken', read: true });
});

test('an addition whose old text survives inside the new text counts as landed', () => {
  const out = sweep({
    store: [doc('aaaaaaaa-add', [{ from: 'A line.', to: 'A line. And more.' }])],
    files: { 'o/r@main:docs/a.md': 'A line. And more.\n' },
  });
  assert.equal(out['aaaaaaaa-add'].verdict, 'dissolvable');
});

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

test('an anchor edit follows the open call that creates its heading', () => {
  const out = sweep({
    store: [
      doc('dddddddd-rename', [{ from: '## Respond forms', to: '## Call forms' }], { file: 'o/r@b:docs/forms/README.md' }),
      doc('dddddddd-anchor', [{ from: 'see [x](README.md#respond-forms)', to: 'see [x](README.md#call-forms)' }]),
    ],
  });
  assert.equal(out['dddddddd-anchor'].pattern, 'consequence of another call');
  // a same-file anchor, or a link into another file, is not that call's heading
  const other = sweep({
    store: [
      doc('dddddddd-rename', [{ from: '## Respond forms', to: '## Call forms' }], { file: 'o/r@b:docs/forms/README.md' }),
      doc('dddddddd-self', [{ from: 'see below', to: 'see [x](#call-forms)' }], { new: true }),
      doc('dddddddd-elsewhere', [{ from: 'see x', to: 'see [x](other.md#call-forms)' }], { new: true }),
    ],
  });
  assert.equal(other['dddddddd-self'].verdict, "owner's");
  assert.equal(other['dddddddd-elsewhere'].verdict, "owner's");
});

test('a pick whose pull request merged weeks ago defaults to keeping what shipped', () => {
  const merged = { state: 'closed', merged: true, merged_at: '2026-11-09T00:00:00Z', url: 'pr' };
  const out = sweep({
    store: [call('eeeeeeee-pick', { kind: 'pick', pr: 'o/r#1' }),
      call('eeeeeeee-fresh', { kind: 'pick', pr: 'o/r#1', created: '2026-12-01T00:00:00+00:00' }),
      call('eeeeeeee-docs', { kind: 'documentation', pr: 'o/r#1' })],
    prs: { 'o/r#1': merged },
  });
  assert.deepEqual(out['eeeeeeee-pick'], { verdict: 'reducible', pattern: 'shipped without the answer', read: false });
  assert.equal(out['eeeeeeee-fresh'].verdict, "owner's");
  // a documentation call waits on its own branch, so its PR merging says nothing
  assert.equal(out['eeeeeeee-docs'].verdict, "owner's");
});

test('a failed read marks the item not checked and the sweep goes on', () => {
  const out = sweep({
    store: [call('ffffffff-x', { pr: 'o/private#2' }), call('ffffffff-y', {})],
    prs: { 'o/private#2': 'fail' },
  });
  assert.equal(out['ffffffff-x'].verdict, 'not checked');
  assert.equal(out['ffffffff-y'].verdict, "owner's");
});

test('an edit that drops a link to a path main no longer has follows the code', () => {
  const out = sweep({
    store: [doc('gggggggg-gone', [{ from: 'See [p](../pages/old.html).', to: 'See the page.' }]),
      doc('gggggggg-placeholder', [{ from: 'See [p](…/pages/old.html).', to: 'See the page.' }]),
      doc('gggggggg-kept', [{ from: 'See [p](../pages/live.html).', to: 'See the page.' }])],
    files: { 'o/r@main:pages/live.html': 'x', 'o/r@main:docs/a.md': 'See [p](../pages/live.html).' },
  });
  assert.deepEqual(out['gggggggg-gone'], { verdict: 'reducible', pattern: 'document follows code', read: false });
  assert.equal(out['gggggggg-kept'].verdict, "owner's");
  assert.notEqual(out['gggggggg-placeholder'].pattern, 'document follows code');
});

test('repository links keep POSIX separators when the host uses Windows paths', () => {
  const out = sweep({
    windowsPaths: true,
    store: [
      doc('wwwwwwww-live', [{ from: 'See [p](../pages/chapter/../live.html).', to: 'See the page.' }]),
      doc('wwwwwwww-gone', [{ from: 'See [p](../pages/old.html).', to: 'See the page.' }]),
    ],
    files: { 'o/r@main:pages/live.html': 'x', 'o/r@main:docs/a.md': 'See [p](../pages/chapter/../live.html).' },
  });
  assert.equal(out['wwwwwwww-live'].verdict, "owner's", 'a live repository path is not missing on Windows');
  assert.deepEqual(out['wwwwwwww-gone'], { verdict: 'reducible', pattern: 'document follows code', read: false });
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
