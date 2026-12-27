// skills/hooks/commit-consent.py — the consent gate, which had no test
// at all until this file.
//
// It refuses a commit, so every one of its answers costs a session a cycle, and
// the expensive answer is the WRONG REFUSAL: a gate that stops a generator is
// the fastest way to teach a session that the answer is --no-verify, which the
// engine's own comment says. Three such refusals have been found by running it,
// each on a file nobody authored: a new contract written to spec, a regenerated
// index, and a vendored copy. The first two were designed out; the third marks
// itself in .gitattributes, and this file is what stops a fourth arriving unseen.
//
// Each case is a throwaway git repository, because the gate reads the INDEX
// (`git show :path`) and the head, not the working tree, so nothing short of a
// real repository exercises what it actually does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { scratch, scratchRepo } from './scratch-git.mjs';

const GATE = join(repoRoot, 'skills/hooks/commit-consent.py');

/** A repo with `seed` committed on main, then `stage` staged on top, on
 *  `branch` when one is named. Returns the gate's exit status and stderr for
 *  `msg`. */
function gate(seed, stage, msg, branch, { script = GATE, merging = false } = {}) {
  const repo = scratchRepo({ files: seed });
  if (merging) repo.put({ '.git/MERGE_HEAD': repo.git('rev-parse', 'HEAD') + '\n' });
  if (branch === 'detached') repo.git('checkout', '-q', '--detach');
  else if (branch) repo.git('checkout', '-q', '-b', branch);
  repo.put(stage);
  repo.git('add', '-A');
  repo.put({ MSG: msg });
  const r = spawnSync('python3', [script, 'MSG'], { cwd: repo.dir, encoding: 'utf8' });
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

test('a vendored copy is not authored language where .gitattributes says so, and an unmarked twin is a document', () => {
  // The third, and the one this repo hit: three docs ship inside a plugin skill
  // by being copied from docs/, main revised one, and the commit re-running the
  // copier was refused. A copy can hold no banner, so the mark is beside it.
  const body = '# Surfacing\n\nOne.\n', next = '# Surfacing\n\nTwo.\n', copy = 'skills/default/Surfacing.md';
  const marked = gate({ '.gitattributes': 'skills/default/*.md edit=regenerated\n', 'docs/Surfacing.md': next, [copy]: body }, { [copy]: next }, 'Re-vendor\n');
  assert.equal(marked.status, 0, marked.err);
  // Its copy was committed first: the source is no less a document for that.
  const source = gate({ 'docs/Surfacing.md': body, [copy]: next }, { 'docs/Surfacing.md': next }, 'Reword\n');
  assert.equal(source.status, 1, 'the source of a copy is an authored change');
});

test('a line that only starts like a banner leaves its file a document', () => {
  for (const line of ['Do not edit your PATH by hand.', 'Generated pages come from the build.']) {
    const seed = `# Setup\n\n${line}\n\n`;
    assert.equal(gate({ [DOC]: seed + 'One.\n' }, { [DOC]: seed + 'Two.\n' }, 'Revise\n').status, 1, line);
  }
});

test('each document a commit changes on main needs a trailer that names it', () => {
  const seed = { [DOC]: 'One.\n', 'docs/b.md': 'One.\n' }, stage = { [DOC]: 'Two.\n', 'docs/b.md': 'Two.\n' };
  const one = gate(seed, stage, 'Revise\n\nDoc-change-approved: "yes" -> docs/thing.md\n');
  assert.equal(one.status, 1);
  assert.match(one.err, /documentation changed: docs\/b\.md\./);
  assert.equal(gate(seed, stage, 'Revise\n\nDoc-change-approved: "yes"\n').status, 1, 'a trailer with no path names none');
  const both = gate(seed, stage, 'Revise\n\nDoc-change-approved: "yes" -> docs/thing.md; docs/b.md\n');
  assert.equal(both.status, 0, both.err);
});

test('a document moved and reworded in one commit is a changed one, and a plain move is not', () => {
  const lines = Array.from({ length: 40 }, (_, i) => `Line ${i}.`), text = lines.join('\n') + '\n';
  const move = (body) => ({ [DOC]: null, 'docs/moved.md': body });
  const worded = gate({ [DOC]: text }, move(text.replace('Line 7.', 'Line seven, reversed.')), 'Move it\n');
  assert.equal(worded.status, 1);
  assert.match(worded.err, /documentation changed: docs\/moved\.md/);
  const plain = gate({ [DOC]: text }, move(text), 'Move it\n');
  assert.equal(plain.status, 0, plain.err);
});

test('a gate that cannot read says so and lets the commit through, and a document that is not UTF-8 is still checked', () => {
  const alone = scratch('consent-alone-');
  copyFileSync(GATE, join(alone, 'commit-consent.py'));
  const r = gate({ [DOC]: 'One.\n' }, { [DOC]: 'Two.\n' }, 'Revise\n', undefined, { script: join(alone, 'commit-consent.py') });
  assert.equal(r.status, 0);
  assert.match(r.err, /^commit-consent: documents were not checked: FileNotFoundError: /);
  const latin = gate({ [DOC]: 'One.\n' }, { [DOC]: new Uint8Array([0x43, 0x61, 0x66, 0xe9, 0x0a]) }, 'Revise\n');
  assert.equal(latin.status, 1);
  assert.match(latin.err, /documentation changed: docs\/thing\.md/);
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

test('a merge under way and a message git writes are skipped, and so is the running log', () => {
  const seed = { [DOC]: 'One.\n' }, stage = { [DOC]: 'Two.\n' };
  const merge = gate(seed, stage, 'Merge main into claude/thing\n', undefined, { merging: true });
  assert.equal(merge.status, 0, merge.err);
  for (const msg of ['Revert "Reword the thing"', 'fixup! Reword', 'squash! Reword', 'amend! Reword']) {
    const r = gate(seed, stage, msg + '\n');
    assert.equal(r.status, 0, msg + r.err);
  }
  for (const msg of ['Merge the two sections into one', 'Revert to the plain wording']) {
    assert.equal(gate(seed, stage, msg + '\n').status, 1, msg);
  }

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
