// skills/hooks/commit-consent.py — the consent gate, which had no test
// at all until this file.
//
// It refuses a commit, so every one of its answers costs a session a cycle, and
// the expensive answer is the WRONG REFUSAL: a gate that stops a generator is
// the fastest way to teach a session that the answer is --no-verify, which the
// engine's own comment says. Three such refusals have been found by running it,
// each on a file nobody authored: a new contract written to spec, a regenerated
// index, and a vendored copy. The first two were designed out; the third is the
// `is_copy` rule below, and this file is what stops a fourth arriving unseen.
//
// Each case is a throwaway git repository, because the gate reads the INDEX
// (`git show :path`) and the head, not the working tree, so nothing short of a
// real repository exercises what it actually does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { scratchRepo } from './scratch-git.mjs';

const GATE = join(repoRoot, 'skills/hooks/commit-consent.py');

/** A repo with `seed` committed on main, then `stage` staged on top, on
 *  `branch` when one is named. Returns the gate's exit status and stderr for
 *  `msg`. */
function gate(seed, stage, msg, branch) {
  const repo = scratchRepo({ files: seed });
  if (branch === 'detached') repo.git('checkout', '-q', '--detach');
  else if (branch) repo.git('checkout', '-q', '-b', branch);
  repo.put(stage);
  repo.git('add', '-A');
  repo.put({ MSG: msg });
  const r = spawnSync('python3', [GATE, 'MSG'], { cwd: repo.dir, encoding: 'utf8' });
  return { status: r.status, err: (r.stderr || '').trim() };
}

const DOC = 'docs/thing.md';

test('a modified documentation file is refused without a trailer, and passes with one', () => {
  const seed = { [DOC]: '# Thing\n\nOne.\n' };
  const stage = { [DOC]: '# Thing\n\nTwo.\n' };
  const no = gate(seed, stage, 'Revise the thing\n');
  assert.equal(no.status, 1);
  assert.match(no.err, /documentation changed: docs\/thing\.md/);
  assert.match(no.err, /Doc-change-approved/, 'the prompt names the field to add');

  const yes = gate(seed, stage, 'Revise the thing\n\nDoc-change-approved: "yes, reword it" -> docs/thing.md\n');
  assert.equal(yes.status, 0, yes.err);
});

test('a document whose name is not plain ASCII, or holds a space, is refused as any other is', () => {
  for (const doc of ['docs/M\u00f8de.md', 'docs/two words.md']) {
    const r = gate({ [doc]: '# Thing\n\nOne.\n' }, { [doc]: '# Thing\n\nTwo.\n' }, 'Revise the thing\n');
    assert.equal(r.status, 1, doc);
    assert.ok(r.err.includes('documentation changed: ' + doc), r.err);
  }
});

test('on a feature branch without Doc-branch-approved or a holding branch, edits refuse and point to doc-holds', () => {
  const seed = { [DOC]: '# Thing\n\nOne.\n' };
  const stage = { [DOC]: '# Thing\n\nTwo.\n' };

  const wrongBranch = gate(seed, stage, 'Revise the thing\n', 'claude/revise-thing');
  assert.equal(wrongBranch.status, 1, 'unstaged doc edit on feature branch is refused');
  assert.match(wrongBranch.err, /hold documentation changes in doc-holds\//);

  const escaped = gate(seed, stage, 'Revise the thing\n\nDoc-branch-approved: "keep on work branch" -> docs/thing.md\n', 'claude/revise-thing');
  assert.equal(escaped.status, 0, escaped.err);

  const changeApproved = gate(seed, stage, 'Revise the thing\n\nDoc-change-approved: "approved release r1" -> docs/thing.md\n', 'claude/revise-thing');
  assert.equal(changeApproved.status, 0, changeApproved.err);

  // A detached HEAD can be pushed straight to main, so it is held as main is.
  const loose = gate(seed, stage, 'Revise the thing\n', 'detached');
  assert.equal(loose.status, 1, 'a detached HEAD needs the approval on the commit');
});

test('a NEW documentation file passes on main and refuses unapproved on working or unheld folder branches', () => {
  // The first false positive, on a contract written to spec by the session that
  // had just been asked to write it. There is no prior claim for a go-ahead to
  // have been stretched over, so the trigger is modified-only.
  const out = gate({ 'README.md': 'x\n' }, { [DOC]: '# Thing\n' }, 'Add the thing\n');
  assert.equal(out.status, 0, out.err);
  assert.doesNotMatch(out.err, /documentation changed/, 'on main a new document passes silently');

  // On an unheld docs/* branch and on a working branch it is refused without Doc-branch-approved.
  const branch = gate({ 'README.md': 'x\n' }, { [DOC]: '# Thing\n' }, 'Add the thing\n', 'docs/docs');
  assert.equal(branch.status, 1, branch.err);

  const work = gate({ 'README.md': 'x\n' }, { [DOC]: '# Thing\n' }, 'Add the thing\n', 'claude/add-thing');
  assert.equal(work.status, 1, work.err);
  assert.match(work.err, /hold documentation changes in doc-holds\/.*for docs\/thing\.md/);
});

test('a list whose header says "edit": "propose" is held as a document, read from the index', () => {
  const list = (text) => JSON.stringify({ title: 'Rules', edit: 'propose', items: [{ id: 'a', text }] }, null, 2);
  const no = gate({ 'lists/rules.json': list('One.') }, { 'lists/rules.json': list('Two.') }, 'Revise a rule\n');
  assert.equal(no.status, 1);
  assert.match(no.err, /documentation changed: lists\/rules\.json/);

  // A list made freely is not: its header carries no edit field.
  const free = (text) => JSON.stringify({ title: 'Jot', items: [{ id: 'a', text }] });
  assert.equal(gate({ 'lists/jot.json': free('One.') }, { 'lists/jot.json': free('Two.') }, 'Jot\n').status, 0);
});

test('a generated file is not authored language, and says so in its banner', () => {
  // The second false positive: a docs index the commit hook had rewritten from
  // a CSV three lines earlier.
  const banner = '# Index\n\n_Generated from docs.csv. Do not hand-edit._\n';
  const out = gate({ [DOC]: banner + 'One.\n' }, { [DOC]: banner + 'Two.\n' }, 'Regenerate\n');
  assert.equal(out.status, 0, out.err);
});

test('a vendored copy is not authored language, and cannot say so', () => {
  // The third, and the one this repo hit: three docs ship inside a plugin skill
  // by being copied from docs/, main revised one, and the commit re-running the
  // copier was refused. A banner is not available here, because byte-equality
  // with the source is the whole point and the check that holds the copy in
  // place compares bytes.
  const body = '# Surfacing\n\nOne.\n';
  const next = '# Surfacing\n\nTwo.\n';
  const copy = 'skills/default/Surfacing.md';
  const out = gate({ 'docs/Surfacing.md': next, [copy]: body },
                   { [copy]: next }, 'Re-vendor\n');
  assert.equal(out.status, 0, out.err);
});

test('a copy that has drifted from its source is authored again, and is caught again', () => {
  // The boundary the rule needs, or `is_copy` would excuse every edit to a file
  // that merely shares a name with another. Same name, different bytes, so the
  // twin is not a twin.
  const copy = 'skills/default/Surfacing.md';
  const out = gate({ 'docs/Surfacing.md': '# Surfacing\n\nSource.\n', [copy]: '# Surfacing\n\nSource.\n' },
                   { [copy]: '# Surfacing\n\nDrifted on its own.\n' }, 'Edit the copy\n');
  assert.equal(out.status, 1, 'a drifted copy is an authored change');
  assert.match(out.err, /documentation changed/);
});

test('research the repo declares is not documentation, and a sentence in the file does not make it so', () => {
  // A dated log of what was tried and what came back is research, filed
  // outside documentation (docs/CONSTELLATION.md) and declared in
  // .web-tools.json. The declaration is the one statement: a declared file is
  // exempt, and so is the folder of a declared README.md.
  const manifest = JSON.stringify({ research: [{ path: 'docs/lab/findings.md', kind: 'probe' },
                                               { path: 'docs/probes/README.md', kind: 'probe' }] });
  const seed = { '.web-tools.json': manifest, 'docs/lab/findings.md': '# Findings\n\nOne.\n',
                 'docs/probes/2026-10-20-run.md': '# A run\n\nOne.\n', [DOC]: 'One.\n' };
  const file = gate(seed, { 'docs/lab/findings.md': '# Findings\n\nTwo.\n' }, 'Log a finding\n');
  assert.equal(file.status, 0, file.err);
  const folder = gate(seed, { 'docs/probes/2026-10-20-run.md': '# A run\n\nTwo.\n' }, 'Add to a run\n');
  assert.equal(folder.status, 0, folder.err);

  // Everything else stays documentation, including a file that asks in its own
  // words not to be gated: the in-document sentence was retired for the declaration.
  const other = gate(seed, { [DOC]: 'Two.\n' }, 'Revise\n');
  assert.equal(other.status, 1, 'an undeclared document is still gated');
  const said = '# Notes\n\nA log. Do not ask anyone to approve these.\n\n';
  const sentence = gate({ [DOC]: said + 'One.\n' }, { [DOC]: said + 'Two.\n' }, 'Revise\n');
  assert.equal(sentence.status, 1, 'a sentence in the document is not a declaration');
});

test('a file in the retired task tracker is not gated, new or changed, whatever its name', () => {
  const out = gate({ 'README.md': 'x\n' },
                   { 'tracker/tasks/do-a-thing-abc123.md': '# Do a thing\n' },
                   'File a task\n');
  assert.equal(out.status, 0, out.err);
  assert.equal(out.err, '', 'and nothing is said about it');
  // A SKILL.md is documentation wherever it sits, but for the folders the gate leaves out.
  const task = 'tracker/tasks/do-a-thing/SKILL.md';
  const changed = gate({ [task]: 'One.\n' }, { [task]: 'Two.\n' }, 'Edit a task\n');
  assert.equal(changed.status, 0, changed.err);
});

test('a merge or revert message is skipped, and so is the running log', () => {
  const seed = { [DOC]: 'One.\n' };
  const merge = gate(seed, { [DOC]: 'Two.\n' }, "Merge branch 'main'\n");
  assert.equal(merge.status, 0, merge.err);
  const revert = gate(seed, { [DOC]: 'Two.\n' }, 'Revert "Reword the thing"\n');
  assert.equal(revert.status, 0, revert.err);

  // chron/, blog/ and dump/ are exempt by name: a dated entry in a running log
  // is not a claim anyone approved the language of.
  // A name that is documentation elsewhere, so only the exemption passes it.
  const log = gate({ 'chron/2026/09/SKILL.md': 'One.\n' },
                   { 'chron/2026/09/SKILL.md': 'Two.\n' }, 'Log it\n');
  assert.equal(log.status, 0, log.err);
});

test('a root-level glob stays at the root: a README in a subfolder is not documentation', () => {
  // The fallback registry's `*.md` names the repo root. fnmatch let `*` cross
  // `/`, so it claimed every Markdown file, archive/**/README.md included.
  const nested = gate({ 'archive/x/README.md': '# X\n\nOld.\n' }, { 'archive/x/README.md': '# X\n\nNew.\n' }, 'Revise a nested readme\n');
  assert.equal(nested.status, 0, nested.err);
  const root = gate({ 'README.md': '# R\n\nOld.\n' }, { 'README.md': '# R\n\nNew.\n' }, 'Revise the root readme\n');
  assert.notEqual(root.status, 0);
  assert.match(root.err, /documentation changed: README\.md/);
});


test('a document that moves with its words changed is held to approval as an edit is, and a move alone is not', () => {
  const text = '# Thing\n\nOne.\nTwo.\nThree.\nFour.\n', to = 'docs/other.md';
  const reworded = { [DOC]: null, [to]: text.replace('Four', 'Five') }, moved = { [DOC]: null, [to]: text };
  for (const branch of [undefined, 'claude/move']) {
    const r = gate({ [DOC]: text }, reworded, 'Move the thing\n', branch);
    assert.equal(r.status, 1, branch || 'main');
    assert.match(r.err, /docs\/other\.md/);
    assert.equal(gate({ [DOC]: text }, reworded, 'Move the thing\n\nDoc-change-approved: "yes" -> docs/other.md\n', branch).status, 0);
    assert.equal(gate({ [DOC]: text }, moved, 'Move the thing\n', branch).status, 0, 'a move alone');
  }
});
