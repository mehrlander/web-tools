// lib/kits/doc-kinds.js: the one table saying what kind of document a path
// names, read by the sidebar finder (quick-find.js), the watch feed's text
// label (recent-renders.js) and the Calls view's Docs list (docs-held.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';

const { DocKinds: K } = loadKit('doc-kinds');
const kind = p => K.of(p)?.kind.id ?? null;
const name = p => K.of(p)?.name ?? null;

test('each kind the open documentation calls hold is told from its path', () => {
  const cases = [
    ['skills/look-markers/SKILL.md', 'skills', 'look-markers'],
    ['plugins/h/skills/tasks/SKILL.md', 'skills', 'tasks'],
    ['skills/agents/owner-proxy.md', 'agents', 'owner-proxy'],
    ['.claude/agents/naming.md', 'agents', 'naming'],
    ['inquiries/calls-docs-list-2cdqyz.md', 'inquiries', 'calls-docs-list-2cdqyz'],
    ['inquiries/calls-docs-list-2cdqyz.json', 'inquiries', 'calls-docs-list-2cdqyz'],
    ['tracker/inquiries/calls-docs-list-2cdqyz.md', 'inquiries', 'calls-docs-list-2cdqyz'],
    ['tracker/tasks/fix-x.md', 'tasks', 'fix-x'],
    ['user-calls/abc-slug.json', 'calls', 'abc-slug'],
    ['programs/content/README.md', 'programs', 'content'],
    ['docs/envelopes/user-call.md', 'envelopes', 'user-call'],
    ['CLAUDE.md', 'instructions', 'CLAUDE.md'],
    ['AGENTS.md', 'instructions', 'AGENTS.md'],
    ['docs/forms/README.md', 'readmes', 'forms'],
    ['docs/glossary/senses.csv', 'data', 'senses.csv'],
    ['docs/CONVERSATION.md', 'docs', 'CONVERSATION'],
    ['programs/sessions/survey.md', 'docs', 'survey'],
  ];
  for (const [p, k, n] of cases) {
    assert.equal(kind(p), k, p + ' is ' + k);
    assert.equal(name(p), n, p + ' goes by ' + n);
  }
});

test('a README in an agents or envelopes folder is a README; a root README is a document', () => {
  assert.equal(kind('skills/agents/README.md'), 'readmes');
  assert.equal(kind('docs/envelopes/README.md'), 'readmes');
  assert.equal(kind('README.md'), 'docs');
  assert.equal(K.of('pages/index.html'), null);
});

test('label names a SKILL.md by its skill and a README.md by its folder, any other file by its name', () => {
  assert.equal(K.label('skills/user-calls/SKILL.md'), 'user-calls skill');
  assert.equal(K.label('node/README.md'), 'node README');
  assert.equal(K.label('programs/content/README.md'), 'content README');
  assert.equal(K.label('README.md'), 'README.md', 'the root file keeps its name');
  assert.equal(K.label('docs/CONVERSATION.md'), 'CONVERSATION.md');
  assert.equal(K.label(''), '');
});

const phosphor = readFileSync(path.join(repoRoot, 'node_modules/@phosphor-icons/web/src/regular/style.css'), 'utf8');
test('every kind has a known daisyUI tone and a Phosphor icon', () => {
  for (const k of K.KINDS) {
    assert.ok(phosphor.includes(`.${k.icon}:before`), `${k.id}: ${k.icon} is a Phosphor icon`);
    assert.match(K.cls(k.tone).ink, new RegExp(k.tone === 'neutral' ? 'base-content' : 'text-' + k.tone), k.id + '\'s tone has its classes');
  }
});
