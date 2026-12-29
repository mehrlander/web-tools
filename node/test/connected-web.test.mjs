// The index's folder tier: a derived edge, never mixed with the references people wrote.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';
import { scratch } from './scratch-git.mjs';

// `files` are home's, `priv` web-tools-private's.
function build(files, priv) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'connected-web-'));
  try {
    const home = path.join(dir, 'home'), out = path.join(dir, 'out');
    const none = path.join(dir, 'none'), privRoot = priv ? path.join(dir, 'private') : none;
    for (const [root, set] of [[home, files], [privRoot, priv || {}]]) for (const [name, text] of Object.entries(set)) {
      mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
      writeFileSync(path.join(root, name), text);
    }
    for (const cwd of priv ? [home, privRoot] : [home]) {
      const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd });
      git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'fixture');
    }
    execFileSync('python3', [path.join(repoRoot, 'python/connected-web.py'), '--repo', 'home=' + home,
      ...['web-tools', 'web-tools-private', 'budget-drs'].flatMap(r => ['--repo', r + '=' + (r === 'web-tools-private' ? privRoot : none)]), '--out', out], { stdio: 'pipe' });
    const read = f => readFileSync(path.join(out, f), 'utf8');
    return { map: JSON.parse(read('explore.json')), summary: JSON.parse(read('summary.json')), csv: read('edges.csv'), propositions: JSON.parse(read('backlinks/proposition.json')).targets, inquiries: JSON.parse(read('backlinks/inquiry.json')).targets };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('Markdown descriptions belong to the reference, not the destination', () => {
  const { map } = build({
    'a.md':'# A\n[The cost estimate](data.csv)\n[Source document](https://example.org/doc)\n',
    'b.md':'# B\n[The funding row](data.csv)\n',
    'data.csv':'amount\n4\n'
  });
  const rows = map.links.filter(l => l[3] === 'Markdown link');
  assert.deepEqual(rows.map(l => l[5]).sort(), ['Source document', 'The cost estimate', 'The funding row']);
  assert.equal(map.nodes.find(n => n[0] === 'home:data.csv')[2], '');
});

test('a thread names a chat, the catalog fills gaps and a turn keeps its own context', () => {
  const chat = id => 'https://claude.ai/chat/' + id;
  const { map } = build({
    'chron/chat-threads/books.md': '# Books\n\n[First reading](' + chat('a') + ')\n' +
      '[Reading list](https://mehrlander.github.io/web-tools/pages/turn.html#id=1234abcd&at=2026-01-01)\n',
    'notes.md': '[Chat](' + chat('b') + ')\n',
    'chron/chat-catalog.json': JSON.stringify(['a','b','c'].map(id => ({
      url:chat(id), title:'Catalog ' + id, tags:['books']
    })))
  });
  const names = new Map(map.nodes.map(([key,,name]) => [key,name]));
  assert.equal(names.get('chat:a'), 'First reading');
  assert.equal(names.get('chat:b'), 'Catalog b');
  assert.equal(names.has('chat:c'), false);
  assert.equal(names.get('session:1234abcd'), '');
  const links = map.links.filter(l => l[3] === 'thread manifest link');
  assert.equal(links.length, 2);
  assert.equal(links.find(l => map.nodes[l[1]][1] === 'session')[5], 'Reading list');
});

test('an unlinked file joins the nearest folder README, apart from the written links', () => {
  const { map, summary, csv } = build({
    'README.md': '# Root\n\n[Lab](lab/README.md)\n',
    'lab/README.md': '# Lab\n\n[Named](named.csv)\n',
    'lab/named.csv': 'a\n', 'lab/plain.csv': 'a\n', 'lab/deep/er/data.json': '{}\n',
    'lab/sub/README.md': '# Sub\n', 'lab/sub/run.py': '\n', 'lab/shot.png': 'x',
    'stray/alone.json': '{}\n', 'top.csv': 'a\n',
  });
  const key = i => map.nodes[i][0].replace('home:', '');
  assert.deepEqual(map.folders.map(p => p.map(key)).sort(), [
    ['lab/README.md', 'lab/deep/er/data.json'], ['lab/README.md', 'lab/plain.csv'],
    // A README is under its parent folder's README, not its own.
    ['lab/README.md', 'lab/sub/README.md'], ['lab/sub/README.md', 'lab/sub/run.py'],
  ]);
  // The root README would reach every file, so it hosts none.
  assert.deepEqual(map.isolated.map(key).filter(k => !map.folders.some(p => key(p[1]) === k)), ['stray/alone.json', 'top.csv']);
  assert.equal(map.isolated.length, 6, 'a file with only a folder README still counts as unlinked');
  assert.deepEqual(map.links.map(l => [key(l[0]), key(l[1]), l[2]]), [['README.md', 'lab/README.md', 2], ['lab/README.md', 'lab/named.csv', 2]]);
  assert.deepEqual(summary.tiers, { 2: 2, 4: 4 });
  assert.equal(csv.split('\n').filter(l => l.startsWith('4,folder README,')).length, 4);
});

test('a user call that names several clauses of one inquiry links to that inquiry each time', () => {
  const { map, csv } = build({ 'README.md': '# Home\n' }, {
    'inquiries/2026-10-01-one.md': '# One\n',
    'user-calls/2026-10-02-call.json': JSON.stringify({ id: '2026-10-02-call', name: 'Call', inquiry_record: '2026-10-01-one#3,4,5' }),
  });
  assert.equal(csv.split('\n').filter(l => l.includes('user-call inquiry_record')).length, 3);
  assert.deepEqual(map.nodes.map(n => n[0]).filter(k => /inquiries\/\d\.md/.test(k)), [], 'no clause read as an inquiry');
});

test('an inquiry links to the charter of the program it names, and a blank one to nothing', () => {
  const { csv } = build({ 'README.md': '# Home\n' }, {
    'programs/content/README.md': '# Content\n',
    'inquiries/one.md': '---\nid: one\nprogram: content\n---\n# One\n',
    'inquiries/two.md': '---\nid: two\nprogram:\nstatus: open\n---\n# Two\n',
    'inquiries/three.md': '---\nprogram: gone\n---\n# Three\n',
  });
  const rows = csv.split('\n').filter(l => l.includes(',inquiry program,')).map(l => l.split(',').filter(c => /^web|direct|missing/.test(c)).join(' '));
  assert.deepEqual(rows, ['web-tools-private:inquiries/one.md web-tools-private:programs/content/README.md direct',
    'web-tools-private:inquiries/three.md web-tools-private:programs/gone/README.md missing']);
});

test('a record kept as data keeps its links, and a Markdown link to it still reaches it', () => {
  const { map, csv, inquiries } = build({ 'README.md': `# Home\n[one](https://github.com/mehrlander/${'web-tools-private'}/blob/main/inquiries/one-abc123.md)\n` }, {
    'programs/content/README.md': '# Content\n',
    'inquiries/one-abc123.json': JSON.stringify({ id: 'one-abc123', title: 'One', program: 'content', related: [{ id: 'two-abc123', note: 'beside it.' }] }),
    'inquiries/one-abc123.md': '---\nid: one-abc123\n---\n# An older form\n',
    'inquiries/two-abc123.md': '---\nid: two-abc123\n---\n# Two\n\nSee [one](one-abc123.md).\n',
    'inquiries/three-abc123.json': '{bad',
    'user-calls/call.json': JSON.stringify({ id: 'call', name: 'Call', inquiry_record: 'one-abc123.md#1' }),
  });
  const rows = csv.split('\n').filter((l) => l.includes('one-abc123'));
  assert.ok(rows.some((l) => /inquiry program/.test(l)) && rows.some((l) => /inquiry ## Related.*two-abc123/.test(l)), csv);
  assert.deepEqual(map.nodes.map((n) => n[0]).filter((k) => /one-abc123|two-abc123/.test(k)).sort(),
    ['web-tools-private:inquiries/one-abc123.json', 'web-tools-private:inquiries/two-abc123.md'], 'one node a record');
  assert.deepEqual(inquiries['one-abc123'].map((b) => b.f).sort(), ['Markdown link', 'inquiry prose link', 'user-call inquiry_record']);
});

test('a proposition lists what links to it or names it, by its number, a document of it or an id from before it had one', () => {
  const { propositions } = build({ 'README.md': '# Home\n' }, {
    'propositions/40.json': '{}', 'propositions/7.json': '{}', 'propositions/ids.json': JSON.stringify({ 'e39dc56a-old-hold': [7] }),
    'inquiries/one.md': '# One\n\nSee [the page](https://mehrlander.github.io/web-tools/pages/matter.html#id=40-2).\n',
    'inquiries/two.md': '# Two\n\n- Proposition 40 waits, as does e39dc56a-old-hold.\n- Proposition 99 is not in the store, nor is f00dcafe-no-such-hold.\n',
  });
  const named = Object.fromEntries(Object.entries(propositions).map(([n, list]) => [n, list.map((b) => [b.l, b.f])]));
  assert.deepEqual(named, { 40: [['One', 'inquiry prose link'], ['Two', 'inquiry names proposition']], 7: [['Two', 'inquiry names proposition']] });
  assert.match(propositions[7][0].c, /^Proposition 40 waits/);
});

test('a link to a full commit id reads the file as it was, so one since removed is not missing', () => {
  const at = (ref) => ['https://github.com', 'mehrlander', 'home', 'blob', ref, 'gone.md'].join('/'), sha = 'd8c22d82ed4634abf3ed22252067cd843931f90f';
  const { map } = build({ 'a.md': `# A\n[then](${at(sha)})\n[now](${at('main')})\n[kept](${at(sha).replace('gone', 'a')})\n` });
  const end = (why) => { const l = map.links.find((x) => x[5] === why); return [map.nodes[l[1]][0], l[4]]; };
  assert.deepEqual(end('then'), [at(sha), 'direct']);
  assert.deepEqual(end('now'), ['home:gone.md', 'missing']);
  assert.equal(map.links.find((x) => x[5] === 'kept')?.[4] || 'direct', 'direct');
});

test('a record that does not parse is counted, and the index is written without it', () => {
  const call = id => JSON.stringify({ id, name: id, inquiry_record: 'thing-abc123' });
  const good = { 'inquiries/thing-abc123.md': '# Thing\n', 'user-calls/a.json': call('a'), 'user-calls/b.json': call('b'),
    'notes/notes.jsonl': '{"id":"n1","about":"mehrlander/home"}\n', 'propositions/ids.json': '{}' };
  assert.equal(build({ 'README.md': 'x\n' }, good).summary.unread, 0);
  const { summary, csv } = build({ 'README.md': 'x\n', 'chron/chat-catalog.json': '[' },
    { ...good, 'user-calls/b.json': '{bad', 'notes/notes.jsonl': '{bad\n' + good['notes/notes.jsonl'],
      'propositions/ids.json': '{bad', 'inquiries/thing-abc123.md': '# Thing\nproposition 3\n' });
  assert.equal(summary.unread, 4);
  assert.match(csv, /user-calls\/a\.json/);
  assert.match(csv, /note:n1/);
});

test('the workflow publishes the index first and then fails on the count, printing no name', () => {
  const yml = readFileSync(path.join(repoRoot, '.github/workflows/connected-web.yml'), 'utf8');
  const last = yml.slice(yml.lastIndexOf('- name:'));
  assert.ok(yml.indexOf('Publish the private snapshot') < yml.lastIndexOf('- name:'));
  const code = /<<'PY'\n([^]*?)\n +PY/.exec(last)[1].replace(/^ {10}/gm, '');
  const dir = scratch('connected-web-');
  const at = path.join(dir, 'private/state/connected-web');
  mkdirSync(at, { recursive: true });
  const check = unread => {
    writeFileSync(path.join(at, 'summary.json'), JSON.stringify({ unread }));
    return spawnSync('python3', ['-c', code], { cwd: dir, encoding: 'utf8' });
  };
  assert.equal(check(0).status, 0);
  const red = check(2);
  assert.equal(red.status, 1);
  assert.equal(red.stderr.trim(), '2 record(s) could not be read and are left out of the index');
});

test('a branch with a slash resolves, a missing path on main does not borrow one, and a dated name is not a proposition', () => {
  const at = 'https://github.com/mehrlander/web-tools/blob/';
  const [links, propositions] = py('python/connected-web.py', `
e = m.Estate.__new__(m.Estate); e.proposition_ids = {'20261124-abc123': 7}
e.files = {'web-tools': {'docs/x.md', 'docs/y.md'}, 'web-tools-private': {'propositions/7.json', 'propositions/40.json'}}
e.folders = {'web-tools': {'docs'}, 'web-tools-private': {'propositions'}}
[[e.classify(u, 'web-tools', '')[0] for u in args[0]], [(e.proposition(i) or [None])[0] for i in args[1]]]`,
  { args: [[at + 'claude/thing/docs/x.md', at + 'main/old/docs/y.md', at + 'main/docs/y.md'], ['20261124-sketch', '40', '40-2', '20261124-abc123']] });
  assert.deepEqual(links, ['web-tools:docs/x.md', 'web-tools:old/docs/y.md', 'web-tools:docs/y.md']);
  assert.deepEqual(propositions,
    [null, 'web-tools-private:propositions/40.json', 'web-tools-private:propositions/40.json', 'web-tools-private:propositions/7.json']);
});
