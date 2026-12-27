// skills/hooks/invocation.py: the UserPromptSubmit hook that adds an
// invocation's entry, and its skill's text, to the session's context when the
// owner's prompt says it. Driven as a subprocess over a scratch session root
// holding a web-tools-private checkout with an Invocations list; the hook
// runs from a scratch plugin whose two skills are one short enough to add whole
// and one too long.
import { test, after } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { repoRoot } from '../repo-root.mjs';

const PLUGIN = mkdtempSync(path.join(tmpdir(), 'invocation-plugin-'));
after(() => rmSync(PLUGIN, { recursive: true, force: true }));
const HOOK = path.join(PLUGIN, 'hooks/invocation.py');
const SPRINT = '# Writing sprint\n\nPunch up the text.';
for (const [dir, body] of [['hooks', ''], ['writing-sprint', SPRINT], ['tend', 'Tend the workspace.\n'.repeat(500)]]) {
  mkdirSync(path.join(PLUGIN, dir));
  if (body) writeFileSync(path.join(PLUGIN, dir, 'SKILL.md'), `---\nname: ${dir}\n---\n\n${body}\n`);
}
for (const f of ['invocation.py', 'hook_strings.py', 'hook-strings.csv']) copyFileSync(path.join(repoRoot, 'skills/hooks', f), path.join(PLUGIN, 'hooks', f));
const HOOKS_JSON = JSON.parse(
  readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));

const LIST = { title: 'Invocations', items: [
  { id: 'a', text: 'SPUR', note: 'Short ask.' },
  { id: 'b', text: 'TOUR', note: 'Full ask.\n\nSecond paragraph.' },
  { id: 'c', text: 'not a request', note: 'Lowercase words, default case any.' },
  { id: 'd', text: 'PAF', note: 'Working name.', kind: 'draft' },
  { id: 'e', text: 'dish', note: 'A briefing.', match: ['\\bdish\\b', 'give me the scoop'] },
  { id: 'f', text: 'writing sprint', note: 'Punch it up.', skill: 'writing-sprint' },
  { id: 'g', text: 'tend', note: 'Tend.', skill: 'tend', match: ['^\\W*tend\\b'] },
  { id: 'h', text: 'SNO', note: 'Exact by choice.', case: 'exact', skill: 'no-such-skill' },
  { id: 'i', text: 'relay', note: 'Lowercase, exact by choice.', case: 'exact' },
  { id: 'j', text: 'LOUD', note: 'Capitals, any case by choice.', case: 'any' },
] };

function root(list = LIST, file = 'invocations.json') {
  const dir = mkdtempSync(path.join(tmpdir(), 'invocation-'));
  mkdirSync(path.join(dir, 'web-tools', 'docs'), { recursive: true });
  if (list !== null) {
    mkdirSync(path.join(dir, 'web-tools-private', 'lists'), { recursive: true });
    writeFileSync(path.join(dir, 'web-tools-private', 'lists', file), JSON.stringify(list));
  }
  return dir;
}

// The payload's cwd is the sibling checkout's docs/ folder, so the hook has to
// climb to the session root to find the list. Each call is a new session
// unless one is given.
const run = (dir, input) => execFileSync('python3', [HOOK], {
  input: typeof input === 'string' ? input
    : JSON.stringify({ cwd: path.join(dir, 'web-tools', 'docs'), session_id: randomUUID(), ...input }),
  encoding: 'utf8',
}).trim();

const context = (out) => {
  const d = JSON.parse(out).hookSpecificOutput;
  assert.equal(d.hookEventName, 'UserPromptSubmit');
  return d.additionalContext;
};

const within = (fn) => { const dir = root(); try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };

test('a capitalized name adds its whole entry, and only its own', () => within(dir => {
  const msg = context(run(dir, { prompt: 'Give me a TOUR of this.' }));
  assert.match(msg, /TOUR: Full ask\.\n\nSecond paragraph\./);
  assert.doesNotMatch(msg, /Short ask|Lowercase/);
}));

test('a draft entry says it is a draft', () => within(dir => {
  assert.match(context(run(dir, { prompt: 'a PAF here' })), /PAF: \(draft\) Working name\./);
}));

test('two names add two entries, in list order', () => within(dir => {
  const msg = context(run(dir, { prompt: 'A TOUR later, a SPUR now.' }));
  assert.ok(msg.indexOf('SPUR: Short ask.') < msg.indexOf('TOUR: Full ask.'));
}));

test('exact names stay silent on lowercase, longer words and no list', () => {
  within(dir => {
    for (const prompt of ['take a tour', 'TOURS and SPURRED', 'Tour', 'see MYTOUR now', 'a DETOUR', 'UNSPUR', 'sno', '']) {
      assert.equal(run(dir, { prompt }), '', `silent on ${JSON.stringify(prompt)}`);
    }
    assert.equal(run(dir, 'not json'), '', 'silent on an unparseable payload');
  });
  const bare = root(null);
  try {
    assert.equal(run(bare, { prompt: 'a TOUR' }), '', 'silent with no web-tools-private checkout');
  } finally { rmSync(bare, { recursive: true, force: true }); }
});

test('an ordinary word matches in any case, by its patterns, once per session', () => within(dir => {
  assert.match(context(run(dir, { prompt: 'Not A Request, really' })), /not a request: Lowercase/);
  assert.match(context(run(dir, { prompt: 'Dish on the glossary' })), /dish: A briefing\./);
  assert.match(context(run(dir, { prompt: 'give me the scoop' })), /dish: A briefing\./, 'a phrase form');
  const session_id = randomUUID();
  assert.match(context(run(dir, { prompt: 'dish', session_id })), /dish: A briefing\./);
  assert.equal(run(dir, { prompt: 'dish again', session_id }), '', 'not twice in one session');
  const exact = randomUUID();
  run(dir, { prompt: 'a TOUR', session_id: exact });
  assert.match(context(run(dir, { prompt: 'a TOUR', session_id: exact })), /TOUR/, 'an exact name fires every time');
}));

test('an entry\'s case key overrides what its capitals say', () => within(dir => {
  assert.match(context(run(dir, { prompt: 'a relay' })), /relay: Lowercase/);
  assert.equal(run(dir, { prompt: 'a Relay' }), '');
  assert.match(context(run(dir, { prompt: 'not so loud' })), /LOUD: Capitals/);
}));

test('a pattern narrows an ordinary word: tend only at the start', () => within(dir => {
  assert.equal(run(dir, { prompt: 'sessions tend to drift' }), '');
  assert.match(context(run(dir, { prompt: 'tend the workspace' })), /tend: Tend\./);
}));

test('a match written as one phrase is that phrase, not its letters', () => {
  const dir = root({ items: [{ id: 'a', text: 'dish', note: 'A briefing.', match: 'give me the dish' }] });
  assert.equal(run(dir, { prompt: 'zebra' }), '');
  assert.match(context(run(dir, { prompt: 'Give me the dish on it' })), /dish: A briefing\./);
  rmSync(dir, { recursive: true, force: true });
});

test('a named skill adds its SKILL.md text without frontmatter', () => within(dir => {
  const msg = context(run(dir, { prompt: 'a writing sprint on this' }));
  assert.ok(msg.includes('The writing-sprint skill governs writing sprint. Its text:\n\n' + SPRINT));
  assert.doesNotMatch(msg, /^name: writing-sprint/m);
}));

test('a skill too long for the context cap, or missing, gets a load instruction', () => within(dir => {
  const msg = context(run(dir, { prompt: 'tend' }));
  assert.match(msg, /Load it now with the Skill tool \(portable:tend\)/);
  assert.ok(msg.length < 10000, 'under the 10,000-character cap');
  assert.match(context(run(dir, { prompt: 'SNO' })), /Load it now with the Skill tool \(portable:no-such-skill\)/);
}));

test('a word quoted in a harness turn is not a request', () => within(dir => {
  for (const prompt of [
    '<agent-message from="a1">The report quotes SPUR and TOUR.</agent-message>',
    '[SYSTEM NOTIFICATION - NOT USER INPUT]\nAgent finished; its report mentions a SPUR.',
    '<system-reminder>a TOUR</system-reminder>',
  ]) assert.equal(run(dir, { prompt }), '', `silent on ${JSON.stringify(prompt)}`);
  const msg = context(run(dir, { prompt: 'Give me a SPUR. <task-notification>a TOUR</task-notification>' }));
  assert.match(msg, /SPUR: Short ask\./);
  assert.doesNotMatch(msg, /TOUR:/, 'the owner\'s own words still count, the quoted ones do not');
}));

test('the list\'s old name, lists/acronyms.json, still answers', () => {
  const dir = root(LIST, 'acronyms.json');
  try {
    assert.match(context(run(dir, { prompt: 'a SPUR' })), /SPUR: Short ask\./);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('nested canonical lists take precedence and work from task checkouts', () => within(dir => {
  const lists = path.join(dir, 'web-tools-private', 'main', 'lists');
  mkdirSync(lists, { recursive: true });
  writeFileSync(path.join(lists, 'invocations.json'), JSON.stringify({ items: [
    { text: 'TOUR', note: 'The canonical nested entry.' },
  ] }));
  for (const cwd of [lists, path.join(dir, 'web-tools-private'),
    path.join(dir, 'web-tools-private', 'lists'), path.join(dir, 'web-tools-private-main', 'lists'),
    path.join(dir, 'web-tools', 'worktrees', 'task')]) {
    const msg = context(run(dir, { prompt: 'A TOUR, please.', cwd }));
    assert.match(msg, /TOUR: The canonical nested entry\./);
    assert.doesNotMatch(msg, /Full ask/);
  }
}));

test('it is registered once, on UserPromptSubmit, through the plugin root', () => {
  const entries = (HOOKS_JSON.hooks.UserPromptSubmit || [])
    .filter(e => e.hooks.some(h => h.command.includes('invocation.py')));
  assert.equal(entries.length, 1);
  assert.match(entries[0].hooks[0].command, /\$\{CLAUDE_PLUGIN_ROOT\}/);
});
