// skills/hooks/default-files-hint.py: the UserPromptSubmit notice that the
// default skill files changed since the session last read them. Driven as a
// subprocess over a scratch plugin cache: two copies of default/ side by side,
// a transcript whose harness entries name the copy the session loaded, and the
// plugin root pointing at the copy the plugin carries now.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/default-files-hint.py');
const HOOKS_JSON = JSON.parse(
  readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));

const OLD = 'aaaaaaaaaaa1';
const NEW = 'bbbbbbbbbbb2';

function cache({ conversation = 'rules v2', craft = 'craft v1', drop = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'default-files-hint-'));
  const portable = path.join(dir, 'cache/web-tools/portable');
  const copy = (sha, conv, crafts) => {
    const d = path.join(portable, sha, 'default');
    mkdirSync(d, { recursive: true });
    writeFileSync(path.join(d, 'SKILL.md'), ['# The default session context', ...['CONVERSATION.md', 'QUALIFIED-WRITING.md', '../documentation/SKILL.md'].map(f => '- `${CLAUDE_SKILL_DIR}/' + f + '` is read')].join('\n') + '\n');
    writeFileSync(path.join(d, 'CONVERSATION.md'), `# Conversation\n${conv}\n`);
    writeFileSync(path.join(d, 'QUALIFIED-WRITING.md'), '# Qualified writing\n');
    mkdirSync(path.join(portable, sha, 'documentation'), { recursive: true });
    writeFileSync(path.join(portable, sha, 'documentation', 'SKILL.md'), `# Documentation\n${crafts}\n`);
  };
  if (!drop) copy(OLD, 'rules v1', 'craft v1');
  copy(NEW, conversation, craft);
  return { dir, portable, root: path.join(portable, NEW) };
}

// One transcript line per entry, in the harness's shape: a skill load is an
// isMeta user message whose text opens with the base directory.
const load = (portable, sha) => JSON.stringify({
  type: 'user', isMeta: true,
  message: { role: 'user', content: [{ type: 'text',
    text: `Base directory for this skill: ${portable}/${sha}/default\n\n# The default session context` }] },
});
const toolOutput = (portable, sha) => JSON.stringify({
  type: 'user', toolUseResult: {},
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1',
    content: `head: Base directory for this skill: ${portable}/${sha}/default` }] },
});

function run(c, entries, root = c.root) {
  const transcript = path.join(c.dir, 'session.jsonl');
  writeFileSync(transcript, entries.join('\n') + '\n');
  return execFileSync('python3', [HOOK], {
    input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', transcript_path: transcript }),
    env: { ...process.env, CLAUDE_PLUGIN_ROOT: root }, encoding: 'utf8',
  }).trim();
}
const context = (out) => {
  const d = JSON.parse(out).hookSpecificOutput;
  assert.equal(d.hookEventName, 'UserPromptSubmit');
  return d.additionalContext;
};

test('a session that read an older copy is told the commit, the files and what to do', () => {
  const c = cache();
  try {
    const msg = context(run(c, [load(c.portable, OLD)]));
    assert.match(msg, /at commit aaaaaaa\b/, 'names the commit the session read');
    assert.match(msg, /now carries bbbbbbb\./, 'names the commit the plugin carries');
    assert.match(msg, /\. Changed since: CONVERSATION\.md\. Invoke/, 'names only the file that differs');
    assert.doesNotMatch(msg, /QUALIFIED-WRITING|SKILL\.md/);
    assert.match(msg, /Invoke \/portable:default and review them before your next response/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('it names each changed file\'s version, now and as read', () => {
  const c = cache({ craft: 'craft v2' });
  const put = (sha, file, text) => { mkdirSync(path.join(c.portable, sha, path.dirname(file)), { recursive: true }); writeFileSync(path.join(c.portable, sha, file), text); };
  const table = (sha, conv, craft) => put(sha, 'hooks/doc-versions.csv', 'document,version\n' + Array.from({ length: conv }, (_, i) => `docs/CONVERSATION.md,${i + 1}\n`).join('')
    + `docs/QUALIFIED-WRITING.md,1\nskills/default/SKILL.md,1\nskills/documentation/SKILL.md,${craft}\n`);
  const said = () => context(run(c, [load(c.portable, OLD)]));
  try {
    table(NEW, 3, 5);
    assert.match(said(), /Changed since: CONVERSATION\.md, documentation\/SKILL\.md\. Invoke/, 'the copy it read is from before the versions');
    table(OLD, 2, 5);
    assert.equal(said(), 'You last read the default skill files at commit aaaaaaa. The plugin now carries bbbbbbb. Changed since: '
      + 'CONVERSATION.md (now version 3; you read version 2), documentation/SKILL.md (changed, still version 5). Invoke /portable:default and review them before your next response.');
    put(NEW, 'default/SKILL.md', '- `${CLAUDE_SKILL_DIR}/MANDATE.md` is new\n'); put(NEW, 'default/MANDATE.md', 'x\n');
    assert.match(said(), /: CONVERSATION\.md [^:]+, MANDATE\.md, SKILL\.md \(changed, still version 1\), documentation/, 'a file with no version is its name alone');
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('a version moving in the plugin\'s copy is not itself a changed default file', () => {
  const c = cache({ conversation: 'rules v1' });
  try {
    for (const [sha, v] of [[OLD, 1], [NEW, 2]]) {
      mkdirSync(path.join(c.portable, sha, 'hooks'), { recursive: true });
      writeFileSync(path.join(c.portable, sha, 'hooks/doc-versions.csv'), `document,version\ndocs/CONVERSATION.md,${v}\n`);
    }
    assert.equal(run(c, [load(c.portable, OLD)]), '');
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('backslash paths in harness load markers are compared and clear after a current load', () => {
  const c = cache();
  const backslashLoad = sha => {
    const entry = JSON.parse(load(c.portable, sha));
    entry.message.content[0].text = entry.message.content[0].text.replaceAll('/', '\\');
    return JSON.stringify(entry);
  };
  try {
    assert.match(context(run(c, [backslashLoad(OLD)])), /Changed since: CONVERSATION\.md\./);
    assert.equal(run(c, [backslashLoad(OLD), backslashLoad(NEW)]), '');
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('documentation, read from beside the folder, counts as a default file', () => {
  const c = cache({ conversation: 'rules v1', craft: 'craft v2' });
  try {
    const msg = context(run(c, [load(c.portable, OLD)]));
    assert.match(msg, /Changed since: documentation\/SKILL\.md\./, 'names documentation alone');
    assert.doesNotMatch(msg, /CONVERSATION|QUALIFIED-WRITING/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('it clears itself: a later load of the current copy silences it', () => {
  const c = cache();
  try {
    assert.equal(run(c, [load(c.portable, OLD), load(c.portable, NEW)]), '');
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('a plugin that moved without touching the default skill files says nothing', () => {
  const c = cache({ conversation: 'rules v1' });
  try {
    assert.equal(run(c, [load(c.portable, OLD)]), '');
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('code and data the hooks keep beside the documents are no default files', () => {
  const c = cache({ conversation: 'rules v1' });
  try {
    for (const [sha, bytes] of [[OLD, 'one'], [NEW, 'two']]) {
      const d = path.join(c.portable, sha, 'default');
      mkdirSync(path.join(d, '__pycache__'));
      for (const f of ['cite-kinds.csv', 'cite_kinds.py', '__pycache__/cite_kinds.cpython-313.pyc']) writeFileSync(path.join(d, f), bytes);
    }
    assert.equal(run(c, [load(c.portable, OLD)]), '');
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('the skill names each document it has a session read in the form the hook looks for', () => {
  const skill = readFileSync(path.join(repoRoot, 'skills/default/SKILL.md'), 'utf8');
  const listed = [...skill.matchAll(/\$\{CLAUDE_SKILL_DIR\}\/([^\s`]+\.md)/g)].map(m => m[1]);
  assert.deepEqual(listed.sort(), ['../documentation/SKILL.md', 'CONVERSATION.md', 'QUALIFIED-WRITING.md', 'WORKING-MANDATE.md']);
});

test('only the harness\'s own loads count, not the same phrase in tool output', () => {
  const c = cache();
  try {
    assert.equal(run(c, [load(c.portable, NEW), toolOutput(c.portable, OLD)]), '',
      'a record printed in tool output is not the session\'s own load');
    const prose = JSON.parse(load(c.portable, OLD));
    prose.message.content[0].text = 'The record quoted: ' + prose.message.content[0].text;
    assert.equal(run(c, [load(c.portable, NEW), JSON.stringify(prose)]), '',
      'a marker quoted inside prose is not a harness load');
    const ordinary = JSON.parse(load(c.portable, OLD));
    delete ordinary.isMeta;
    assert.equal(run(c, [load(c.portable, NEW), JSON.stringify(ordinary)]), '',
      'a marker without isMeta is not a harness load');
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('when the copy read is gone from disk, it says the files may have changed', () => {
  const c = cache({ drop: true });
  try {
    const msg = context(run(c, [load(c.portable, OLD)]));
    assert.match(msg, /no longer on disk, so they may have changed/);
    assert.match(msg, /Invoke \/portable:default/);
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('anything it was not aimed at passes silently, and it never fails a turn', () => {
  const c = cache();
  try {
    assert.equal(run(c, []), '', 'no load of the default skill in the transcript');
    assert.equal(run(c, ['not json', load(c.portable, OLD)], path.join(c.dir, 'nowhere')), '',
      'a plugin root with no default/ folder');
    // The JSON array is no payload at all, so the hook raises on it.
    for (const input of ['not json', '{}', '[1]', JSON.stringify({ transcript_path: path.join(c.dir, 'missing.jsonl') })]) {
      assert.equal(execFileSync('python3', [HOOK], { input, env: { ...process.env, CLAUDE_PLUGIN_ROOT: c.root, TMPDIR: c.dir },
        encoding: 'utf8' }).trim(), '', `silent on ${input.slice(0, 40)}`);
    }
  } finally { rmSync(c.dir, { recursive: true, force: true }); }
});

test('it is registered once, on UserPromptSubmit, through the plugin root', () => {
  const entries = (HOOKS_JSON.hooks.UserPromptSubmit || [])
    .filter(e => e.hooks.some(h => h.command.includes('default-files-hint.py')));
  assert.equal(entries.length, 1);
  assert.match(entries[0].hooks[0].command, /\$\{CLAUDE_PLUGIN_ROOT\}/);
});
