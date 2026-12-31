// skills/hooks/session-detail-caption.py: the hook that prints the line a reply
// closes with. Driven as a subprocess over a scratch transcript in the
// harness's shapes and real git checkouts under a scratch project root, with
// TMPDIR pointed at the scratch folder so each test keeps its own state file.
// The hook's clock is fixed at NOW through SESSION_CAPTION_NOW and its zone
// set through OWNER_TZ, so times are written relative to NOW, half a minute
// clear of each boundary, and every line carries the same STAMP.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, appendFileSync, renameSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';
import { GIT_ENV, gitWith, scratchRepo } from './scratch-git.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/session-detail-caption.py');
const HOOKS_JSON = JSON.parse(
  readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
const PAGES = 'https://mehrlander.github.io/web-tools/pages/';
const SESSION = 'f701fa79-e1c0-5997-b6c3-709182f8e137';
const APP = 'https://mehrlander.github.io/web-tools/app/';
// The 🗳️ mark: the Props view on one session's or one role's propositions, by
// proposition, and the 🎫 mark: a program's open inquiries.
const MINE = (n) => `[🗳️${n}](${APP}?view=props&group=matter&session=f701fa79)`;
const ROLE = (n, role) => `[🗳️${n}](${APP}?view=props&group=matter&role=${role})`;
const INQ = (n, program) => `[🎫${n}](${APP}?view=inquiries&program=${program}&status=open)`;
// The 💬 link: the turn page at an ask's instant, the session's own by default.
const TURN = (at, id = 'f701fa79') => PAGES + 'turn.html#id=' + id + '&at=' + at;
// The closing mark: the Sessions program's emoji, linking its page.
const MARK = '[🎙️](https://mehrlander.github.io/web-tools/app/?view=program&program=sessions)';
const SESSIONS = { name: 'sessions', emoji: '🎙️' };  // the declaration the mark reads
const GAP = ' \u00a0';  // between two code spans; one space between any other two parts
const CLOSE = 'Close the reply with that line, unchanged, as its session detail caption.';
const WAKE = '<task-notification>\n<task-id>a1</task-id>';  // a prompt that is not the owner's, of no kind it names
const MIN = 60_000, HOUR = 60 * MIN;
const NOW = Date.parse('2026-11-14T18:14:00Z');
const SUBMIT = new Date(NOW).toISOString();  // an ask being submitted: the hook's own clock
const STAMP = '11/14 10:14am';  // NOW in America/Los_Angeles
const ago = (ms) => new Date(NOW - ms).toISOString();

// ── Transcript entries, in the shapes the harness writes ───────────────────
const line = (entry) => JSON.stringify({ isSidechain: false, ...entry });
const typed = (text, at = ago(5 * MIN), more = {}) =>
  line({ type: 'user', origin: { kind: 'human' }, timestamp: at, message: { role: 'user', content: text }, ...more });
const reply = (tokens, more = {}) => line({
  type: 'assistant', timestamp: ago(MIN),
  message: { role: 'assistant', model: 'claude-fable-5-2', content: [{ type: 'text', text: 'ok' }],
    usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: tokens - 1002, output_tokens: 50 } },
  ...more,
});
// A message sent while the model was working: the attachment that delivers it,
// then the queue entry that takes it off the queue, both under one id.
const midTurn = (text, origin, id = 'c0ffee') => [
  line({ type: 'attachment', timestamp: ago(3 * MIN),
    attachment: { type: 'queued_command', prompt: text, source_uuid: id, commandMode: 'prompt', origin } }),
  JSON.stringify({ type: 'queue-operation', operation: 'remove', reason: 'absorbed_mid_turn',
    timestamp: ago(3 * MIN), content: text, commandUuid: id }),
];

function scratch({ archive = true } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'session-detail-caption-'));
  const root = path.join(dir, 'work');
  mkdirSync(root);
  if (archive) store(path.join(root, 'archive'));
  const transcript = path.join(dir, 'session.jsonl');
  writeFileSync(path.join(dir, 'programs.json'), JSON.stringify({ programs: [SESSIONS] }));
  // `entries` rewrites the transcript whole, which a harness never does, so a
  // test that runs twice over different entries gives each run its own session.
  // A run passes no prompt unless it gives one, so that it neither counts an
  // owner's message nor names what started a turn.
  const run = (entries, payload = {}, env = {}, hook = HOOK) => {
    if (entries) writeFileSync(transcript, entries.join('\n') + '\n');
    return execFileSync('python3', [hook], {
      input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', transcript_path: transcript,
        session_id: SESSION, cwd: root, ...payload }),
      env: { ...GIT_ENV, TMPDIR: dir, CLAUDE_PROJECT_DIR: root, SESSIONS_STORE: '', SESSION_RENDER_LINKS_NO_GH: '1',
        SESSION_CAPTION_NOW: String(NOW / 1000), OWNER_TZ: 'America/Los_Angeles',
        WEB_TOOLS_PROGRAMS: path.join(dir, 'programs.json'), ...env },
      encoding: 'utf8',
    }).trim();
  };
  return { dir, root, transcript, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}

// The session archive as session-record.sh recognises it: a checkout whose
// manifest declares a sessions store that holds the runner.
function store(repo) {
  mkdirSync(path.join(repo, 'sessions', 'tools'), { recursive: true });
  writeFileSync(path.join(repo, '.web-tools.json'), JSON.stringify({ sessions: 'sessions' }));
  writeFileSync(path.join(repo, 'sessions', 'tools', 'on-stop.sh'), '');
}

// A checkout with an origin/main and a branch `changed` files ahead of it.
function checkout(root, name, { changed = 0, branch = 'claude/work' } = {}) {
  const { dir: repo, git } = scratchRepo({ files: { 'base-0.txt': 'base\n' }, at: path.join(root, name) });
  const commit = (label, count) => {
    for (let i = 0; i < count; i++) writeFileSync(path.join(repo, `${label}-${i}.txt`), label + '\n');
    git('add', '.');
    git('commit', '-q', '-m', label);
  };
  git('remote', 'add', 'origin', `https://github.com/acme/${name}.git`);
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  if (branch) git('checkout', '-q', '-b', branch);
  if (changed) commit('first', changed);
  return { repo, git, commit };
}

// The caption line, with the event and the instruction under it checked, GAP
// checked to stand between two code spans and nowhere else, and the stamp that
// opens every line and the program link that closes it checked and cut off.
// What is left comes back with each GAP as a single space.
const caption = (out, event = 'UserPromptSubmit') => {
  const d = JSON.parse(out).hookSpecificOutput;
  assert.equal(d.hookEventName, event);
  const [first, second, ...rest] = d.additionalContext.split('\n');
  assert.equal(second, CLOSE);
  assert.deepEqual(rest, []);
  assert.ok(!/` `/.test(first), `two code spans are never one plain space apart: ${first}`);
  assert.ok(!/(?<!`) \u00a0| \u00a0(?!`)/.test(first), `GAP stands only between two code spans: ${first}`);
  const line = first.replaceAll(GAP, ' ');
  const head = `\`${STAMP}\` `, tail = ` ${MARK}`;
  assert.ok(line.startsWith(head), `the line opens with the stamp: ${first}`);
  assert.ok(line.endsWith(tail), `the line closes with the program link: ${first}`);
  return line.slice(head.length, -tail.length);
};

// A proposition as doc-hold.py files one, with one held document unless the
// case names its own.
const T0 = '2026-11-14T10:00:00+00:00';
const held = (file = 'docs/a.md', more = {}) => ({ status: 'held', draft: 1, session: 'f701fa79', slug: 's', file: 'acme/app:' + file,
  created: T0, summary: 'S', edits: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd' }], ...more });
const prop = (n, more = {}) => ({ schema: 'proposition/1', n, title: 'Title ' + n, why: 'W', pairs: [], status: 'open', created: T0, updated: T0,
  sessions: ['f701fa79'], documents: [held()], ...more });
const data = (program, status = 'open') => JSON.stringify({ id: 'x-aaaaaa', title: 'X: y', status, program }, null, 2);
const inquiry = (program, status = 'open') => `---\nid: x-aaaaaa\ntitle: "X: y"\nprogram: ${program}\nstatus: ${status}\n---\n\n# X\n\nprogram: other\n`;
// The scratch archive as a repository whose origin/main holds what land() puts.
function landing(s) {
  const at = path.join(s.root, 'archive');
  const { git, put } = scratchRepo({ files: {}, at });
  const land = (files) => { put(files); git('add', '.'); git('commit', '-q', '--allow-empty', '-m', 'land'); git('update-ref', 'refs/remotes/origin/main', 'HEAD'); };
  return { at, git, put, land };
}

test('the line: the count as the turn link, then the context and what is open', () => {
  const s = scratch();
  try {
    const { land } = landing(s);
    checkout(s.root, 'app', { changed: 1 });
    const out = s.run([typed('It is a new day.', ago(26 * HOUR + 30 * MIN)), reply(120_000),
      typed('Ok go ahead.'), reply(815_600)], { prompt: 'What next?' });
    assert.equal(caption(out), `💬[3](${TURN(SUBMIT)}) \`816k\``, 'a branch ahead of main shows nothing');
    land({ 'propositions/1.json': prop(1) });
    assert.equal(caption(s.run(null, { prompt: 'And now?' })), `💬[3](${TURN(SUBMIT)}) \`816k\` ${MINE(1)}`);
  } finally { s.done(); }
});

const counts = (line) => line.match(/\[(?:🗳️|🎫)\d+\]\([^)]*\)/g) || [];

test('🗳️ counts the propositions with wording of this session\'s that waits on the owner, from origin/main', () => {
  const s = scratch();
  try {
    let i = 0;
    const { land, put, git } = landing(s), open = () => counts(caption(s.run([typed('one'), reply(50_000)], { prompt: 'p' + i++ })));
    land({});
    assert.deepEqual(open(), [], 'none');
    const said = (document, draft, ...ds) => JSON.stringify({ answer: 'approved', at: T0, document, draft, decisions: ds.map((decision, k) => ({ edit: k + 1, decision })) }) + '\n';
    land({
      'propositions/1.json': prop(1, { documents: [held(), held('docs/b.md')] }),
      'propositions/2.json': prop(2, { documents: [held('docs/a.md', { session: 'aaaa1111' })] }),
      'propositions/3.json': prop(3, { status: 'dropped', documents: [held('docs/a.md', { status: 'discarded' })] }),
      'propositions/4.json': prop(4, { documents: [held('docs/a.md', { session: 'aaaa1111' }), held('docs/b.md', { status: 'released' })] }),
      'propositions/5.json': prop(5), 'propositions/5.decisions.jsonl': said(1, 1, 'confirmed', 'discarded'),
      'propositions/6.json': prop(6), 'propositions/6.decisions.jsonl': said(1, 1, 'confirmed', 'sent back'),
      'propositions/7.json': prop(7, { documents: [held('docs/a.md', { draft: 2 })] }), 'propositions/7.decisions.jsonl': said(1, 1, 'confirmed', 'confirmed'),
      'propositions/8.json': '{"n": 8, "session": "f701fa79"',
    });
    assert.deepEqual(open(), [MINE(3)], '1 once for two documents, 6 with an edit undecided, 7 redrafted since; not another session\'s, a closed, a decided or an unreadable one');
    put({ 'propositions/9.json': prop(9) });
    git('add', '.'); git('commit', '-q', '-m', 'not fetched');
    assert.deepEqual(open(), [MINE(3)], 'the checkout\'s own copy is not what the view reads');
    land({ '.web-tools.json': { sessions: 'sessions', hidden: ['acme/app'] } });
    assert.deepEqual(open(), [], 'a repository the estate hides is not in the view');
  } finally { s.done(); }
});

test('a session holding a role is counted by the role, a program with its open inquiries', () => {
  const s = scratch();
  try {
    const declared = path.join(s.dir, 'declared.json');
    writeFileSync(declared, JSON.stringify({ programs: [SESSIONS, { name: 'testing', emoji: '🛡️', session: 'session_01Abc' }],
      standing: [{ name: 'bach', emoji: '🎼', session: 'session_01Cast' }] }));
    let i = 0;
    const { land } = landing(s);
    const as = (id) => JSON.parse(s.run([typed('one'), reply(50_000)], { prompt: 'r' + i++ }, { CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_' + id, WEB_TOOLS_PROGRAMS: declared }))
      .hookSpecificOutput.additionalContext.split('\n')[0];
    const other = [held('docs/a.md', { session: 'aaaa1111' })];
    land({ 'propositions/1.json': prop(1), 'propositions/2.json': prop(2, { role: 'testing', documents: other }), 'propositions/3.json': prop(3, { role: 'testing' }),
      'propositions/4.json': prop(4, { role: 'bach', documents: other }), 'propositions/5.json': prop(5, { role: 'testing-more' }),
      'inquiries/a.md': inquiry('testing'), 'inquiries/b.md': inquiry('testing', 'closed'), 'inquiries/c.md': inquiry('testing-more'), 'inquiries/d.md': inquiry('bach'),
      'inquiries/README.md': 'program: testing\n',
      // As data: one open, one that is the Markdown record above, one closed whose Markdown twin says open, and one broken.
      'inquiries/a.json': data('testing'), 'inquiries/e.json': data('testing'), 'inquiries/f.json': data('testing', 'closed'),
      'inquiries/f.md': inquiry('testing'), 'inquiries/g.json': '{\n  "program": "testing",\n' });
    const program = as('01Abc');
    assert.deepEqual(counts(program), [ROLE(2, 'testing'), INQ(2, 'testing')], 'whoever wrote them; the session\'s own without the role are not counted');
    assert.ok(program.endsWith(' [🛡️](' + APP + '?view=program&program=testing)'), program);
    const cast = as('01Cast');
    assert.deepEqual(counts(cast), [ROLE(1, 'bach')], 'the cast has no inquiries of its own');
    assert.ok(cast.endsWith(' ' + MARK), 'and closes on the Sessions program');
    assert.deepEqual(counts(as('01Nobody')), [MINE(3)], 'no role: by the session');
    land({ 'propositions/2.json': null, 'propositions/3.json': null, 'inquiries/a.md': null, 'inquiries/a.json': null, 'inquiries/e.json': null });
    assert.deepEqual(counts(as('01Abc')), [], 'zeros are left off');
  } finally { s.done(); }
});

test('without the archive, or where it has no origin/main, nothing is counted', () => {
  for (const archive of [false, true]) {
    const s = scratch({ archive });
    try {
      assert.match(caption(s.run([typed('one'), reply(50_000)])), / ?`50k`$/);
    } finally { s.done(); }
  }
});

test('it counts what the owner typed, and a mid-turn message once', () => {
  const s = scratch();
  try {
    const out = s.run([
      typed('one'),
      line({ type: 'user', origin: { kind: 'human' }, timestamp: ago(MIN), toolUseResult: { stdout: 'x' },
        message: { role: 'user', content: [{ type: 'tool_result', content: '{"origin":{"kind":"human"}}' }] } }),
      line({ type: 'user', origin: { kind: 'human' }, isMeta: true, message: { role: 'user', content: 'Base directory for this skill: /x' } }),
      line({ type: 'user', origin: { kind: 'human' }, isCompactSummary: true, message: { role: 'user', content: 'This session is being continued' } }),
      line({ type: 'user', origin: { kind: 'task-notification' }, message: { role: 'user', content: WAKE } }),
      line({ type: 'user', origin: { kind: 'peer', from: 'a1' }, isMeta: true,
        message: { role: 'user', content: 'Another Claude session sent a message' } }),
      line({ type: 'user', isSidechain: true, origin: { kind: 'human' }, message: { role: 'user', content: 'a subagent\'s task' } }),
      reply(40_000),
      ...midTurn('Could we say less?', { kind: 'human' }),
      ...midTurn('<agent-message from="a1">\nreport', { kind: 'peer', from: 'a1' }, 'beef01'),
      ...midTurn(WAKE, { kind: 'task-notification' }, 'beef02'),
      ...midTurn('human', { kind: 'peer', from: 'a1' }, 'beef03'),
      JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: ago(MIN), content: 'two' }),
      typed('two'),
      reply(41_000),
    ]);
    assert.equal(caption(out), `💬[3](${TURN(ago(5 * MIN))}) \`41k\``);
  } finally { s.done(); }
});

test('the prompt being submitted is counted once, whether or not the transcript holds it yet', () => {
  const s = scratch();
  try {
    const count = (entries, payload, i) =>
      Number(/^💬\[(\d+)/.exec(caption(s.run(entries, { session_id: 'case-' + i, ...payload })))[1]);
    assert.equal(count([typed('one'), reply(9000)], { prompt: 'two' }, 0), 2, 'not written yet, as the harness leaves it');
    assert.equal(count([typed('one'), reply(9000), typed('two')], { prompt: ' two\n' }, 1), 2, 'already written');
    assert.equal(count([typed('ok'), reply(9000)], { prompt: 'ok' }, 2), 2, 'the same words as a message already answered');
    assert.equal(count([typed('one'), reply(9000), typed([{ type: 'image', source: {} }, { type: 'text', text: 'look' }])],
      { prompt: 'look' }, 3), 2, 'already written, with a picture');
    ['<task-notification>\n<task-id>a1</task-id>', '<agent-message from="a1">\nreport', '[SYSTEM] wake',
      '<system-reminder>x</system-reminder>', 'Another Claude session sent a message'].forEach((prompt, i) =>
      assert.equal(count([typed('one'), reply(9000)], { prompt }, 10 + i), 1, 'not the owner\'s: ' + prompt.slice(0, 20)));
    assert.equal(count([typed('one'), reply(9000)], { prompt: undefined }, 20), 1, 'no prompt in the payload');
  } finally { s.done(); }
});

// A queued remote notification's envelope, with the summary that names its origins.
const queued = (summary) => '<task-notification>\n<task-type>queued-remote-notifications</task-type>\n<status>pending</status>\n' +
  `<summary>${summary}</summary>\nNotifications are queued for this session (more may arrive before you read them). ` +
  'Call ReadNotifications now, before other work, and keep calling it until it reports 0 remaining.\n</task-notification>';
const SCHEDULED = 'scheduled trigger (the stored prompt of a routine or task on this account)';
const GITHUB = 'GitHub activity on a subscribed PR';

test('a turn the owner did not start folds a glyph for its source into the count', () => {
  const s = scratch();
  try {
    const entries = [typed('one'), reply(50_000)];
    const kinds = [
      [queued(`1 unread notification (${SCHEDULED}: 1)`), ' ◷'],
      [queued(`1 unread notification (${GITHUB}: 1)`), ' ↯'],
      [queued(`4 unread notifications (${GITHUB}: 4)`), ' ↯'],
      [queued(`2 unread notifications (${SCHEDULED}: 1, ${GITHUB}: 1)`), ' ◷↯'],
      [queued(`3 unread notifications (${GITHUB}: 2, ${SCHEDULED}: 1)`), ' ↯◷'],
      [queued('1 unread notification (message from another Claude session: 1)'), '🧑‍💼'],
      [queued(`2 unread notifications (message from another Claude session: 1, ${GITHUB}: 1)`), '🧑‍💼↯'],
      ['<agent-message from="a1">\n[Subagent hand-back] The report follows:\n  Done.', '🧑‍🔧'],
      ['Another Claude session sent a message:\n<agent-message from="a1">\n[Subagent hand-back] Done.', '🧑‍🔧'],
      ['Another Claude session sent a message:\n<agent-message from="a1">\nreport', '🧑‍💼'],
      ['<cross-session-message from-session="session_01X">\nhello\n</cross-session-message>', '🧑‍💼'],
      ['<channel source="plugin:slack">\nhello\n</channel>', ' ↯'],
      ['<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n<summary>Agent "Fix the GitHub activity feed" finished</summary>\n</task-notification>',
        '🧑‍🔧'],
      ['<task-notification>\n<task-id>b1</task-id>\n<summary>Background command "npm test" completed (exit code 0)</summary>\n</task-notification>', ' ⚑'],
      [queued('1 unread notification (something new: 1)'), ' ⚑'],
      [WAKE, ' ⚑'],
      ['[SYSTEM] wake', ''],
      ['<system-reminder>x</system-reminder>', ''],
    ];
    const shown = py(HOOK, '[m.counted(1, m.started_by("UserPromptSubmit", {"prompt": p})) for p in args]', { args: kinds.map(([p]) => p) });
    kinds.forEach(([prompt, glyphs], i) => assert.equal(shown[i], '1' + glyphs, prompt.slice(0, 60)));
    assert.equal(caption(s.run(entries, { prompt: kinds[0][0], session_id: 'kind' })), `💬[1 ◷](${TURN(ago(5 * MIN), 'kind')}) \`50k\``);

    assert.equal(caption(s.run(entries, { prompt: 'What next?', session_id: 'owner' })),
      `💬[2](${TURN(SUBMIT, 'owner')}) \`50k\``, 'an owner\'s prompt keeps the line as it was');
    assert.equal(caption(s.run(entries, { session_id: 'none' })), `💬[1](${TURN(ago(5 * MIN), 'none')}) \`50k\``,
      'no prompt in the payload names no kind');
    const bash = s.run(entries, { hook_event_name: 'PostToolUse', tool_name: 'Bash', session_id: 'bash',
      prompt: queued(`1 unread notification (${GITHUB}: 1)`) });
    assert.equal(caption(bash, 'PostToolUse'), `💬[1](${TURN(ago(5 * MIN), 'bash')}) \`50k\``, 'nor does a Bash call');
  } finally { s.done(); }
});

test('a first prompt, before any transcript, is message one', () => {
  const s = scratch();
  try {
    assert.equal(caption(s.run(null, { prompt: 'Hello' })), `💬[1](${TURN(SUBMIT)})`);
  } finally { s.done(); }
});

test('the context is the last main-conversation response that used any, rounded to the thousand', () => {
  const s = scratch();
  try {
    const context = (entries, i) => caption(s.run(entries, { session_id: 'case-' + i })).match(/`\d+k`/)?.[0];
    assert.equal(context([typed('one'), reply(350_400)], 0), '`350k`');
    assert.equal(context([typed('one'), reply(350_600), reply(900_000, { isSidechain: true })], 1), '`351k`', 'not a subagent\'s');
    const notice = line({ type: 'assistant', message: { role: 'assistant', model: '<synthetic>',
      content: [{ type: 'text', text: 'You\'ve reached your limit.' }],
      usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 } } });
    assert.equal(context([typed('one'), reply(350_400), notice], 2), '`350k`', 'not a notice written in the model\'s place');
    assert.equal(caption(s.run([typed('one')], { session_id: 'case-3' })), `💬[1](${TURN(ago(5 * MIN), 'case-3')})`,
      'no response yet: the part is left off');
  } finally { s.done(); }
});

test('with the archive checked out the count links the turn page, wherever the store sits', () => {
  const s = scratch({ archive: false });
  try {
    const entries = [typed('one'), reply(50_000)];
    const app = checkout(s.root, 'app', { changed: 1 });
    assert.match(caption(s.run(entries)), /^🗨️/, 'no archive yet');
    // Two folders down from the scratch folder, where the search does not look.
    const far = path.join(s.dir, 'far', 'away');
    assert.match(caption(s.run(entries, {}, { SESSIONS_STORE: path.join(far, 'sessions') })), /^🗨️/, 'a named store that is not there');
    store(far);
    assert.match(caption(s.run(entries)), /^🗨️/, 'and not found unnamed');
    assert.equal(caption(s.run(entries, {}, { SESSIONS_STORE: path.join(far, 'sessions') })),
      `💬[1](${TURN(ago(5 * MIN))}) \`50k\``, 'named by SESSIONS_STORE');
    store(path.join(s.root, 'private'));
    assert.match(caption(s.run(entries)), /^💬\[1\]\(/, 'a child of the root');
    assert.match(caption(s.run(entries, { cwd: app.repo }, { CLAUDE_PROJECT_DIR: app.repo })), /^💬\[1\]\(/, 'a sibling of the root');
    writeFileSync(path.join(s.root, 'private', 'sessions', 'tools', 'on-stop.sh.off'), '');
    rmSync(path.join(s.root, 'private', 'sessions', 'tools', 'on-stop.sh'));
    assert.match(caption(s.run(entries)), /^🗨️/, 'a declared store without its runner is not the archive');
  } finally { s.done(); }
});

test('without the archive the count links the branch page of the current checkout', () => {
  const s = scratch({ archive: false });
  try {
    const entries = [typed('one'), reply(50_000)];
    assert.equal(caption(s.run(entries)), `💬1 \`50k\``, 'no checkout either: the count stands alone');
    const app = checkout(s.root, 'app', { changed: 1 });
    const lib = checkout(s.root, 'lib', { changed: 2, branch: 'claude/busy-bell' });
    assert.equal(caption(s.run(entries)),
      `🗨️[1](${PAGES}branch.html#gh=acme/lib@claude/busy-bell) \`50k\``,
      'from above the checkouts, the one with the most files changed');
    assert.equal(caption(s.run(entries, { cwd: path.join(app.repo, 'src') })),
      `🗨️[1](${PAGES}branch.html#gh=acme/app@claude/work) \`50k\``, 'the one the working directory is in');
    lib.git('checkout', '-q', '--detach');
    assert.match(caption(s.run(entries)), /^🗨️\[1\]\(\S+branch\.html#gh=acme\/lib\) /, 'a detached HEAD names no branch');
  } finally { s.done(); }
});

test('after a Bash call it speaks only when a count moved, and asks git only when something did', () => {
  const s = scratch();
  try {
    const { land, at } = landing(s);
    land({ 'propositions/1.json': prop(1) });
    const bash = (more = {}) => s.run(null, { hook_event_name: 'PostToolUse', tool_name: 'Bash', prompt: undefined, ...more });
    assert.equal(caption(s.run([typed('one'), reply(50_000)], { prompt: 'two' })), `💬[2](${TURN(SUBMIT)}) \`50k\` ${MINE(1)}`);
    appendFileSync(s.transcript, typed('two') + '\n' + reply(60_000) + '\n');
    assert.equal(bash(), '', 'nothing moved');

    // Nothing moved, so git is not asked: with the objects gone it would
    // answer differently, and the hook would speak.
    renameSync(path.join(at, '.git', 'objects'), path.join(at, '.git', 'objects.away'));
    assert.equal(bash(), '', 'the stat mark alone decides');
    renameSync(path.join(at, '.git', 'objects.away'), path.join(at, '.git', 'objects'));

    land({ 'notes/a.md': 'x\n' });
    assert.equal(bash(), '', 'a commit of anything else leaves the count where it was');
    land({ 'propositions/2.json': prop(2) });
    assert.equal(bash({ agent_id: 'a1' }), '', 'a subagent\'s Bash call is passed over');
    assert.equal(caption(bash(), 'PostToolUse'), `💬[2](${TURN(ago(5 * MIN))}) \`60k\` ${MINE(2)}`, 'a proposition filed moved the count');
    assert.equal(bash(), '', 'said once');
    land({ 'propositions/1.json': null, 'propositions/2.json': null });
    assert.equal(caption(bash(), 'PostToolUse'), `💬[2](${TURN(ago(5 * MIN))}) \`60k\``, 'none left: the part goes');
  } finally { s.done(); }
});

// The installed plugin is a copy of skills/ alone, so python/ is not beside the
// hook there. The rule for what waits and the URLs come from skills/ too.
test('in the installed plugin layout, skills/ without python/, the counts still print', () => {
  const s = scratch();
  try {
    const plugin = path.join(s.dir, 'plugin');
    for (const d of ['hooks', 'default', 'documentation']) cpSync(path.join(repoRoot, 'skills', d), path.join(plugin, d), { recursive: true });
    landing(s).land({ 'propositions/1.json': prop(1) });
    assert.deepEqual(counts(caption(s.run([typed('one'), reply(50_000)], {}, {}, path.join(plugin, 'hooks', path.basename(HOOK))))), [MINE(1)]);
  } finally { s.done(); }
});

test('a Bash call with no caption printed yet prints one', () => {
  const s = scratch();
  try {
    checkout(s.root, 'app', { changed: 1 });
    writeFileSync(s.transcript, [typed('one'), reply(50_000)].join('\n') + '\n');
    const bash = () => s.run(null, { hook_event_name: 'PostToolUse', tool_name: 'Bash', prompt: undefined });
    assert.equal(caption(bash(), 'PostToolUse'), `💬[1](${TURN(ago(5 * MIN))}) \`50k\``);
    assert.equal(bash(), '');
  } finally { s.done(); }
});

test('the owner count is kept, and a run reads only what was appended since', () => {
  const s = scratch();
  try {
    const count = (out) => Number(/^💬\[(\d+)/.exec(caption(out))[1]);
    const first = typed('one', ago(2 * HOUR + 30 * MIN));
    assert.equal(count(s.run([first, reply(9000), typed('two'), reply(9000)])), 2);

    // The part already read is rewritten in place, same length, so that a
    // second pass over it would count one fewer.
    const kept = readFileSync(s.transcript, 'utf8');
    writeFileSync(s.transcript, kept.replace('"human"', '"robot"'));
    appendFileSync(s.transcript, typed('three') + '\n' + reply(9000) + '\n');
    const out = s.run(null);
    assert.equal(count(out), 3);

    // A line still being written is left for the run that finds it whole.
    const half = typed('four');
    appendFileSync(s.transcript, half.slice(0, 60));
    assert.equal(count(s.run(null)), 3);
    appendFileSync(s.transcript, half.slice(60) + '\n');
    assert.equal(count(s.run(null)), 4);
    assert.equal(count(s.run(null)), 4, 'and counted once');

    // A transcript shorter than what was read is a different file: start over.
    assert.equal(count(s.run([typed('alone')])), 1);
  } finally { s.done(); }
});

test('each session keeps its own state', () => {
  const s = scratch();
  try {
    const entries = [typed('one'), reply(9000)];
    assert.match(caption(s.run(entries, { session_id: 'sess-a' })), /turn\.html#id=sess-a&at=/);
    assert.match(caption(s.run(entries, { session_id: 'sess-b' })), /turn\.html#id=sess-b&at=/);
    assert.equal(JSON.parse(readFileSync(path.join(s.dir, 'session-detail-caption', 'sess-a'), 'utf8')).owner, 1);
  } finally { s.done(); }
});

test('anything it was not aimed at passes silently, and it never fails a turn', () => {
  const s = scratch();
  try {
    assert.equal(caption(s.run(['not json', typed('one'), reply(9000).slice(0, 80)])), `💬[1](${TURN(ago(5 * MIN))})`,
      'lines it cannot read are skipped');
    assert.equal(caption(s.run(null, { transcript_path: path.join(s.dir, 'missing.jsonl'), session_id: 'sess-x' })),
      `💬[0](${PAGES}session.html#id=sess-x)`, 'no transcript and nobody typing: the link alone');
    for (const input of ['not json', '{}', '[1]', JSON.stringify({ transcript_path: s.transcript }),
      JSON.stringify({ transcript_path: s.transcript, session_id: '../etc' })]) {
      assert.equal(execFileSync('python3', [HOOK], { input,
        env: { ...GIT_ENV, TMPDIR: s.dir, CLAUDE_PROJECT_DIR: s.root, SESSIONS_STORE: '' },
        encoding: 'utf8' }).trim(), '', `silent on ${input.slice(0, 40)}`);
    }
    // A folder that is a number, which main() cannot read past.
    assert.equal(s.run(null, { cwd: 5 }, { CLAUDE_PROJECT_DIR: '' }), '');
    writeFileSync(path.join(s.dir, 'session-detail-caption', SESSION), 'not json');
    assert.equal(caption(s.run(null)), `💬[1](${TURN(ago(5 * MIN))})`, 'a state file it cannot read is started again');
  } finally { s.done(); }
});

test('the clock: the owner\'s month/day and 12-hour time, or UTC with a Z', () => {
  const cases = [['2026-11-14T18:14:00Z', '11/14 10:14am'], ['2026-11-14T23:07:00Z', '11/14 3:07pm'],
    ['2026-11-14T20:05:00Z', '11/14 12:05pm', 'noon'], ['2026-11-15T08:05:00Z', '11/15 12:05am', 'midnight'],
    ['2026-07-04T16:30:00Z', '7/4 9:30am', 'one-digit month and day, in daylight time'],
    ['2026-12-01T07:59:00Z', '11/30 11:59pm', 'the day before in the owner\'s zone']];
  const at = (cases, zone) => py(HOOK, '[m.clock(at / 1000) for at in args]',
    { args: cases.map(([iso]) => Date.parse(iso)), env: { ...process.env, OWNER_TZ: zone } });
  at(cases, 'America/Los_Angeles').forEach((said, i) => assert.equal(said, cases[i][1], cases[i][2] || cases[i][0]));
  assert.deepEqual(at([['2026-11-14T18:14:00Z'], ['2026-11-14T08:04:00Z']], 'Nowhere/Atlantis'), ['11/14 18:14Z', '11/14 8:04Z'], 'a zone that will not load');
});

test('it is registered on both events, through the plugin root', () => {
  const entries = (event) => (HOOKS_JSON.hooks[event] || [])
    .filter(e => e.hooks.some(h => h.command.includes('session-detail-caption.py')));
  const [prompt, ...morePrompt] = entries('UserPromptSubmit');
  const [bash, ...moreBash] = entries('PostToolUse');
  assert.deepEqual([morePrompt, moreBash], [[], []], 'once on each');
  assert.equal(prompt.matcher, '');
  assert.equal(bash.matcher, 'Bash', 'after a Bash call and no other tool');
  for (const entry of [prompt, bash]) assert.match(entry.hooks[0].command, /^python3 "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\//);
});

test('a program\'s standing session closes on its program\'s emoji, linking its program', () => {
  const s = scratch();
  try {
    const programs = path.join(s.dir, 'programs.json');
    writeFileSync(programs, JSON.stringify({ programs: [SESSIONS,
      { name: 'content', emoji: '🌱' },
      { name: 'testing', label: 'Testing', emoji: '🛡️', session: 'session_01Abc' }] }));
    const as = (remote, file = programs) => JSON.parse(s.run([typed('Hi.'), reply(120_000)], { prompt: 'Hi.' },
      { CLAUDE_CODE_REMOTE_SESSION_ID: remote, WEB_TOOLS_PROGRAMS: file }))
      .hookSpecificOutput.additionalContext.split('\n')[0];
    const mine = as('cse_01Abc');
    assert.ok(mine.startsWith(`\`${STAMP}\` 💬[`), mine);
    assert.ok(mine.endsWith(' [🛡️](https://mehrlander.github.io/web-tools/app/?view=program&program=testing)'), mine);
    assert.ok(!mine.includes('Testing'), 'the line carries no program name');
    const other = as('cse_01Xyz');
    assert.ok(other.endsWith(` ${MARK}`), other);
    const unset = as('');
    assert.ok(unset.endsWith(` ${MARK}`), 'outside a cloud session nothing matches');
    const bare = path.join(s.dir, 'bare.json');
    writeFileSync(bare, JSON.stringify({ programs: [{ name: 'testing', session: 'session_01Abc' }] }));
    assert.ok(as('cse_01Abc', bare).endsWith(' [`‹⋯›`](https://mehrlander.github.io/web-tools/app/?view=program&program=testing)'),
      'a program with no emoji closes on ‹⋯›');
    assert.ok(as('', path.join(s.dir, 'none.json')).endsWith(' [`‹⋯›`](https://mehrlander.github.io/web-tools/app/?view=program&program=sessions)'),
      'unreadable declarations close on ‹⋯›, linking the Sessions program');
  } finally { s.done(); }
});

test('a session holding a cast role closes on the role\'s emoji, linking the role\'s page', () => {
  const s = scratch();
  try {
    const declared = path.join(s.dir, 'declared.json');
    writeFileSync(declared, JSON.stringify({ programs: [SESSIONS, { name: 'testing', emoji: '🛡️', session: 'session_01Abc' }],
      standing: [{ name: 'ranganathan', emoji: '📇', session: 'session_01Cast', page: 'personas/ranganathan/role.md' },
        { name: 'shortcuts', emoji: '📲', session: 'session_01Subject', page: 'programs/domain/subject-sessions.md' },
        { name: 'bach', emoji: '🎼', session: 'session_01Bare' },
        { name: 'both', emoji: '🎭', session: 'session_01Abc', page: 'personas/both/role.md' }] }));
    const as = (remote) => JSON.parse(s.run([typed('Hi.'), reply(120_000)], { prompt: 'Hi.' },
      { CLAUDE_CODE_REMOTE_SESSION_ID: remote, WEB_TOOLS_PROGRAMS: declared }))
      .hookSpecificOutput.additionalContext.split('\n')[0];
    assert.ok(as('cse_01Cast').endsWith(' [📇](https://mehrlander.github.io/web-tools/app/?view=personas&persona=ranganathan)'), 'a cabinet member closes on its persona');
    assert.ok(as('cse_01Subject').endsWith(' [📲](https://mehrlander.github.io/web-tools/app/?view=program&program=domain)'), 'a role page in a program\'s folder closes on that program');
    assert.ok(as('cse_01Bare').endsWith(` ${MARK}`), 'a role with no page closes on the Sessions program');
    assert.ok(as('cse_01Abc').endsWith(' [🛡️](https://mehrlander.github.io/web-tools/app/?view=program&program=testing)'), 'a program session keeps its program');
  } finally { s.done(); }
});

for (const [folder, schema] of [['doc-releases', 'doc-release/1'], ['doc-holds', 'doc-hold/1']])
test(`a decision on a hold in archive/${folder} is named at the next prompt`, () => {
  const s = scratch();
  try {
    const entries = [typed('one'), reply(50_000)];
    const arch = path.join(s.root, 'archive'), held = path.join(arch, folder, 'f701fa79-guide-rel');
    mkdirSync(path.dirname(held));
    const { git } = scratchRepo({ files: {}, at: arch });
    const land = () => { git('add', '.'); git('commit', '-q', '-m', 'hold'); git('update-ref', 'refs/remotes/origin/main', 'HEAD'); };
    writeFileSync(held + '.json', JSON.stringify({ schema, id: 'f701fa79-guide-rel', status: 'held',
      session: 'f701fa79', slug: 'guide-rel', file: 'acme/app:docs/guide.md', created: '2026-12-12T10:00:00+00:00' }));
    land();
    s.run(entries, { prompt: 'p0' });

    writeFileSync(held + '.decisions.jsonl', JSON.stringify({ answer: 'keep', at: '2026-12-12T10:05:00Z' }) + '\n');
    land();
    const second = JSON.parse(s.run(entries, { prompt: 'p1' })).hookSpecificOutput.additionalContext;
    assert.match(second, /Your propositions changed since the last prompt: f701fa79-guide-rel \(1 new decision\)\. Read them with doc-hold\.py decisions <id>\./);
  } finally { s.done(); }
});

const spoken = (out) => JSON.parse(out).hookSpecificOutput.additionalContext;
const row = (at, more = {}) => JSON.stringify({ answer: 'yes', at, ...more }) + '\n';

test('a call filed and answered between two prompts is named, and a session is not told of its own decision', () => {
  const s = scratch();
  try {
    const { land } = landing(s), at = (n) => ({ SESSION_CAPTION_NOW: String(NOW / 1000 + n * 3600) }), entries = [typed('one'), reply(50_000)];
    const when = (h) => new Date(NOW + h * HOUR).toISOString();
    land({ 'propositions/ids.json': {}, 'propositions/9.decisions.jsonl': row(when(-3)) + row(when(-2)) });
    s.run(entries, { prompt: 'p0' }, at(0));
    // The session's first call, and its first wording in a proposition with old decisions.
    land({ 'user-calls/f701fa79-first.json': {}, 'user-calls/f701fa79-first.answers.jsonl': row(when(0.5)), 'propositions/ids.json': { 'f701fa79-x': 9 } });
    const second = spoken(s.run(entries, { prompt: 'p1' }, at(1)));
    assert.match(second, /Your user calls changed since the last prompt: f701fa79-first \(1 new answer\)\./);
    assert.doesNotMatch(second, /propositions changed/, 'nor of decisions older than its part in one');
    assert.doesNotMatch(spoken(s.run(entries, { prompt: 'p2' }, at(2))), /changed since/, 'each is said once');
    // Its own decision under a grant is no news; the owner's beside it is.
    const old = row(when(-3)) + row(when(-2));
    land({ 'propositions/9.decisions.jsonl': old + row(when(2.2), { by: 'claude:f701fa79' }) });
    assert.doesNotMatch(spoken(s.run(entries, { prompt: 'p3' }, at(3))), /changed since/);
    land({ 'propositions/9.decisions.jsonl': old + row(when(2.2), { by: 'claude:f701fa79' }) + row(when(3.5), { by: 'owner' }) });
    assert.match(spoken(s.run(entries, { prompt: 'p4' }, at(4))), /Your propositions changed since the last prompt: 9 \(1 new decision\)\./);
  } finally { s.done(); }
});

test('answers git could not read are told once they are read, and known ones never as new', () => {
  const s = scratch();
  try {
    const { land } = landing(s), entries = [typed('one'), reply(50_000)], call = 'user-calls/f701fa79-a';
    land({ [call + '.json']: {}, [call + '.answers.jsonl']: row(ago(HOUR)) });
    s.run(entries, { prompt: 'p0' });
    const down = { PATH: gitWith('case " $* " in *" cat-file "*) exit 128;; esac').PATH };
    assert.doesNotMatch(spoken(s.run(entries, { prompt: 'p1' }, down)), /changed since/);
    assert.doesNotMatch(spoken(s.run(entries, { prompt: 'p2' })), /changed since/, 'the answer it knew is not given as new');
    land({ [call + '.answers.jsonl']: row(ago(HOUR)) + row(SUBMIT) });
    s.run(entries, { prompt: 'p3' }, down);
    assert.match(spoken(s.run(entries, { prompt: 'p4' })), /f701fa79-a \(1 new answer\)/);
  } finally { s.done(); }
});

test('where git cannot count what waits, the line says so in place of leaving the mark off', () => {
  const s = scratch();
  try {
    landing(s).land({});
    const entries = [typed('one'), reply(50_000)];
    const none = s.run(entries, { prompt: 'p0' });
    assert.doesNotMatch(none, /🗳️/, 'nothing waits, so no mark');
    const down = { PATH: gitWith('case " $* " in *" grep "*) exit 128;; esac').PATH };
    assert.ok(caption(s.run(entries, { prompt: 'p1' }, down)).endsWith(' ' + MINE('?')));
    assert.equal(s.run(entries, { hook_event_name: 'PostToolUse', tool_name: 'Bash' }, down), '', 'and a Bash call says nothing of it');
    assert.doesNotMatch(s.run(entries, { prompt: 'p2' }), /🗳️/);
  } finally { s.done(); }
});

test('a shallow archive is fetched to a bounded depth that keeps its own commits on main', async () => {
  const day = (n) => new Date(Date.parse('2026-11-01T00:00:00Z') + n * 86_400_000).toISOString();
  const repo = scratchRepo({ files: { 'a.md': 'a\n' }, origin: true });
  for (let i = 0; i < 300; i++) execFileSync('git', ['-C', repo.dir, 'commit', '-q', '--allow-empty', '-m', 'old ' + i], { env: GIT_ENV });
  repo.git('branch', 'side');
  for (let i = 5; i < 9; i++) repo.commit('main ' + i, { 'main.md': i + '\n' }, day(i));
  repo.git('push', '-q', 'origin', 'main');
  const url = 'file://' + repo.git('remote', 'get-url', 'origin');
  const at = path.join(repo.dir, '..', 'shallow');
  const git = (...args) => execFileSync('git', ['-C', at, ...args], { env: GIT_ENV, encoding: 'utf8' }).trim();
  execFileSync('git', ['clone', '-q', '--depth=2', url, at], { env: GIT_ENV });
  writeFileSync(path.join(at, 'own.md'), 'own\n');
  git('add', '.'); git('commit', '-q', '-m', 'own');
  repo.git('checkout', '-q', 'side');
  repo.commit('late side', { 'side.md': 's\n' }, day(4));
  repo.git('checkout', '-q', 'main');
  execFileSync('git', ['-C', repo.dir, 'merge', '-q', '--no-ff', '-m', 'merge side', 'side'],
    { env: { ...GIT_ENV, GIT_AUTHOR_DATE: day(10), GIT_COMMITTER_DATE: day(10) } });
  repo.git('push', '-q', 'origin', 'main');
  const bound = () => py('skills/hooks/session-detail-caption.py', `import subprocess
m.fetch_bound(lambda *a: subprocess.run(["git", "-C", args["at"], *a], capture_output=True).stdout)`, { args: { at }, env: GIT_ENV });
  const args = bound();
  assert.equal(args.length, 1);
  git('fetch', '-q', ...args, 'origin', 'main');
  assert.equal(git('rev-parse', 'origin/main'), repo.git('rev-parse', 'main'));
  assert.ok(git('merge-base', 'HEAD', 'origin/main'), 'the checkout\'s own commit still has its place on main');
  assert.throws(() => git('cat-file', '-e', repo.git('rev-parse', 'side~250')), 'the side\'s oldest commits did not come');
  // A deeper read of main that the checkout's own history no longer meets.
  git('checkout', '-q', '--orphan', 'apart'); git('commit', '-q', '-m', 'apart');
  git('fetch', '-q', '--depth=260', 'origin', 'main');
  assert.ok(Number(git('rev-list', '--count', 'HEAD..origin/main')) > 200, 'main holds more than the margin');
  assert.deepEqual(bound(), ['--depth=200'], 'commits that share nothing with main are not counted as behind it');
  git('fetch', '-q', '--unshallow', 'origin');
  assert.deepEqual(bound(), [], 'a full checkout is not made shallow');
});
