// node/test/user-call-matters.test.mjs
// Selective landing in the user-calls skill's script (skills/user-calls/user-call.py):
// a doc release's per-edit `needs` and its `matters`, as doc-release.py
// checks them through this script's functions; `closure`, what a matter needs to land; and how a regeneration
// (refresh_edits) carries both onto the edits worked out again.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = path.join(repoRoot, 'skills', 'user-calls', 'user-call.py');
const RELEASE_SCRIPT = path.join(repoRoot, 'skills', 'documentation', 'doc-release.py');
const HARNESS = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("user_call", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
out = []
for fn, a in json.loads(sys.argv[2]):
    try:
        out.append(getattr(m, fn)(*a))
    except ValueError as e:
        out.append({"error": str(e)})
print(json.dumps(out))`;
const pyAt = (script, calls) => {
  const r = spawnSync('python3', ['-B', '-c', HARNESS, script, JSON.stringify(calls)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const pyMany = (calls) => pyAt(SCRIPT, calls);
const py = (fn, ...args) => pyMany([[fn, args]])[0];

// Five edits shaped like the first case, d0e921ea-conversation-links: edits 2
// and 3 each carry a part of two matters, edit 5 needs part of edit 4, and
// edit 4's caption part needs code on main.
const CALL = () => ({
  session: 'a710e806', slug: 'conv', kind: 'documentation',
  question: 'Apply 5 edits to docs/x.md?', brief: 'Five edits.',
  file: 'o/r@docs/docs:docs/x.md', base: 'main',
  edits: [
    { from: 'a', to: 'A' },
    { from: 'b', to: 'B', needs: [{ edit: 3, part: 'move out', for: 'move in' }] },
    { from: 'c', to: 'C', needs: [{ edit: 2, part: 'move in', for: 'move out' }] },
    { from: 'd', to: 'D', needs: [{ code: 'o/r#1773', path: 'hook.py', for: 'caption' }, { edit: 5, for: 'rule in' }] },
    { from: 'e', to: 'E', needs: [{ edit: 4, part: 'rule in' }] },
  ],
  matters: [
    { id: 'drop-sign', title: 'Drop the sign', covers: [{ edit: 2, part: 'sign line' }, { edit: 3, part: 'sign link' }] },
    { id: 'lead', title: 'Compact the lead', covers: [{ edit: 2, part: 'move in' }] },
    { id: 'rule', title: 'Move the rule', covers: [{ edit: 5 }] },
    { id: 'all-four', title: 'Edit four whole', covers: [{ edit: 4 }] },
  ],
});
const brief = (r) => r.edits.map((x) => `${x.edit}:${x.parts.join('+') || 'whole'}`);

test('a release holds needs and matters to their shape', () => {
  const rows = [
    ['the first case', (c) => c, null],
    ['an edit needing itself', (c) => { c.edits[0].needs = [{ edit: 1 }]; }, 'names the edit it sits on'],
    ['a need past the last edit', (c) => { c.edits[0].needs = [{ edit: 9 }]; }, 'past the call'],
    ['code without a path', (c) => { c.edits[0].needs = [{ code: 'o/r#2' }]; }, 'with the path'],
    ['code with a part', (c) => { c.edits[0].needs = [{ code: 'o/r@b', path: 'p', part: 'x' }]; }, 'not both'],
    ['another call by a bad id', (c) => { c.edits[0].needs = [{ call: 'nope', edit: 1 }]; }, "another call's id"],
    ['another call, edit past this call', (c) => { c.edits[0].needs = [{ call: 'a710e806-other', edit: 9 }]; }, null],
    ['an empty needs', (c) => { c.edits[0].needs = []; }, '1 to 12'],
    ['a two-line for', (c) => { c.edits[0].needs = [{ edit: 2, for: 'a\nb' }]; }, '.for is one line'],
    ['a matter id twice', (c) => { c.matters[1].id = 'drop-sign'; }, 'used twice'],
    ['a matter without a title', (c) => { delete c.matters[0].title; }, 'title is one line'],
    ['a matter covering nothing', (c) => { c.matters[0].covers = []; }, 'at least one edit'],
    ['a matter covering a missing edit', (c) => { c.matters[0].covers = [{ edit: 6 }]; }, 'past the call'],
  ];
  const calls = rows.map(([, f]) => { const c = CALL(); f(c); return ['check', [c]]; });
  pyAt(RELEASE_SCRIPT, calls).forEach((errs, i) => {
    const [what, , words] = rows[i];
    if (words === null) assert.deepEqual(errs, [], what);
    else assert.ok(errs.some((e) => e.includes(words)), `${what}: ${JSON.stringify(errs)}`);
  });
});

test('closure: a part follows only the needs for that part, and a needed part stays a part', () => {
  const [sign, lead, rule, four] = pyMany(['drop-sign', 'lead', 'rule', 'all-four'].map((m) => ['closure', [CALL(), m]]));
  assert.deepEqual(brief(sign), ['2:sign line', '3:sign link'], 'the sign parts need nothing');
  assert.deepEqual(sign.code, []);
  assert.deepEqual(brief(lead), ['2:move in', '3:move out'], 'moving a block in needs its removal');
  assert.deepEqual(brief(rule), ['4:rule in', '5:whole'], 'edit 5 needs only the rule part of edit 4');
  assert.deepEqual(rule.code, [], "the caption's code need is not the rule part's");
  assert.deepEqual(brief(four), ['4:whole', '5:whole']);
  assert.deepEqual(four.code.map((x) => `${x.code} ${x.path} ${x.via}`), ['o/r#1773 hook.py edit 4']);
  assert.match(py('closure', CALL(), 'nope').error, /no matter 'nope'.*drop-sign/);
});

test('closure follows a need into another call, and names a call it cannot read', () => {
  const c = CALL();
  c.edits[0].needs = [{ call: 'a710e806-other', edit: 2 }];
  c.matters.push({ id: 'one', title: 'One', covers: [{ edit: 1 }] });
  const r = py('closure', c, 'one');
  assert.deepEqual(r.edits.map((x) => [x.call, x.edit]), [[null, 1], ['a710e806-other', 2]]);
  assert.deepEqual(r.unread, ['a710e806-other']);
});

test('the closure command prints a draft matter, with the code that must be on main', () => {
  const f = path.join(mkdtempSync(path.join(tmpdir(), 'closure-')), 'draft.json');
  writeFileSync(f, JSON.stringify(CALL()));
  const r = spawnSync('python3', ['-B', SCRIPT, 'closure', f, 'all-four'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^matter all-four: Edit four whole\n {2}edit 4 \(whole\), from matter all-four\n {2}edit 5 \(whole\), from edit 4\n/);
  assert.match(r.stdout, /code that must be on main first:\n {2}o\/r#1773 hook\.py, needed by edit 4/);
});

test('a regeneration carries needs and matters onto the edits worked out again', () => {
  const c = CALL();
  c.edits[1].why = 'kept';
  c.matters[0].covers.push({ edit: 1 });
  c.matters.push({ id: 'gone', title: 'Landed', covers: [{ edit: 1 }] });
  // Edit 1 landed on main, so it drops out; the base moved under edit 2's
  // old text, so it is found by its unchanged `to`; the rest shift down one.
  const found = [{ from: 'b2', to: 'B' }, { from: 'c', to: 'C' }, { from: 'd', to: 'D' }, { from: 'e', to: 'E' }];
  const code = `import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("user_call", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
spec = importlib.util.spec_from_file_location("doc_release", sys.argv[3])
rel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rel)
c, found = json.loads(sys.argv[2])
dropped = m.refresh_edits(c, found)
print(json.dumps([dropped, c, rel.check(c)]))`;
  const r = spawnSync('python3', ['-B', '-c', code, SCRIPT, JSON.stringify([c, found]), RELEASE_SCRIPT], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const [dropped, d, errs] = JSON.parse(r.stdout);
  assert.deepEqual(dropped, []);
  assert.deepEqual(errs, [], 'the regenerated release still passes its check');
  assert.equal(d.edits[0].from, 'b2');
  assert.equal(d.edits[0].why, 'kept', "edit 2's writing follows its unchanged to");
  assert.deepEqual(d.edits.map((e) => (e.needs || []).map((n) => n.edit ?? n.code)), [[2], [1], ['o/r#1773', 4], [3]]);
  assert.deepEqual(d.matters.map((m) => [m.id, m.covers.map((x) => x.edit)]),
    [['drop-sign', [1, 2]], ['lead', [1]], ['rule', [4]], ['all-four', [3]]], 'a matter whose edits all landed goes');
});
