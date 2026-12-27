// skills/naming/check-names.py over a workspace of small repositories: each
// lookup finds what is there, joins a longer name's words, and says what it
// could not read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const SCRIPT = path.join(repoRoot, 'skills/naming/check-names.py');
const root = scratch('names-');
const wt = scratchRepo({ at: path.join(root, 'web-tools'), files: {
  'docs/glossary/terms.csv': 'term,general,variants,cf,note\ncard,qualify,,,\nlook link,yes,look-links,,\nlone,yes,,,\n',
  'docs/glossary/senses.csv': 'term,sense,domain,gloss,home,status,replaced_by\ncard,page,content,a bordered box,docs/a.md,current,\n'
    + 'card,old,lists,a row,docs/a.md,retired,entry\nlook link,page,content,a page link,docs/a.md,current,\n',
  'docs/registries.csv': 'id,path\ndrop-links,x.csv\n',
  'docs/app-routes.csv': 'key,label\nstage,Stage\n',
  'pages/pages.csv': 'label,title\ncard,Card page\n',
  'skills/drop-link/SKILL.md': '# x\n', 'skills/agents/scout.md': '# x\n',
  'docs/a.md': 'A Drop link, and a drop_link.\nCards are not a card.\n',
  'docs/b.md': 'A wildcard.\n', 'dist/app.js': 'card drop link\n', 'x/node_modules/y.js': 'card\n',
} });
wt.commit('Say it once more', { 'docs/c.md': 'the drop-link\n' });
scratchRepo({ at: path.join(root, 'home'), files: { 'n.md': 'a card, a card\n' } });
const run = (args, cwd = wt.dir) => execFileSync('python3', [SCRIPT, '--web-tools', wt.dir, ...args], { cwd, env: GIT_ENV, encoding: 'utf8' });
const ask = (...args) => Object.fromEntries(JSON.parse(run([...args, '--json'])).candidates.map(c => [c.name, c]));

test('files are counted per repository as whole words, without built files or dependencies', () => {
  const r = ask('card', 'drop link');
  assert.deepEqual([r.card.repos['web-tools'].files, r.card.repos.home.files], [4, 1],
    'the two glossary files, the page list and a.md; not wildcard, dist/ or node_modules/');
  assert.equal(r['drop link'].repos['web-tools'].files, 2, 'joined by a space, an underscore or a hyphen');
});

test('the glossary gives every sense, a retired one with its successor, and a variant its term', () => {
  const r = ask('card', 'look links', 'lone', 'nothing here');
  assert.deepEqual(r.card.glossary.map(s => [s.domain, s.status, s.replaced_by]), [['content', 'current', ''], ['lists', 'retired', 'entry']]);
  assert.deepEqual(r['look links'].glossary.map(s => s.variant_of || s.gloss), ['look link', 'a page link']);
  assert.deepEqual(r.lone.glossary.map(s => s.status), ['listed, no sense']);
  assert.deepEqual(r['nothing here'].glossary, []);
});

test('a name a skill, agent, registry, page or route already has is taken', () => {
  const r = ask('drop link', 'drop links', 'scout', 'card', 'stage');
  assert.deepEqual(Object.values(r).map(c => c.taken), [[['skill', 'drop-link']], [['registry', 'drop-links']],
    [['agent', 'scout']], [['page', 'card']], [['app route', 'Stage'], ['app route', 'stage']]]);
});

test('an invocation clashes by its text or its pattern, and a missing list is said, not skipped', () => {
  assert.match(run(['dish']), /\| not read \|[\s\S]*no Invocations list/);
  wt.put({ 'inv.json': { items: [{ text: 'dish', match: ['\\bdish(es)?\\b'] }, { text: 'TOUR' }] } });
  const r = ask('dish', 'dishes', 'tour', '--invocations', path.join(wt.dir, 'inv.json'));
  assert.deepEqual(Object.values(r).map(c => c.invocations.map(i => [i.text, i.how])),
    [[['dish', 'same word']], [['dish', 'its pattern matches']], [['TOUR', 'same word']]]);
});

test('--since-when names the oldest commit that added the word', () => {
  const r = ask('drop link', 'the drop link', '--since-when');
  const use = n => r[n].repos['web-tools'].first_use;
  assert.equal(use('the drop link').subject, 'Say it once more');
  assert.notEqual(use('drop link').commit, use('the drop link').commit);
  assert.equal(use('drop link').shallow, false);
  assert.equal(r['drop link'].repos.home.first_use, undefined, 'a repository without the word is not searched');
});

test('--hits quotes a line from as many files as asked', () => {
  const { quotes } = ask('drop link', '--hits', '1')['drop link'].repos['web-tools'];
  assert.deepEqual(quotes, [{ file: 'docs/a.md', line: 1, text: 'A Drop link, and a drop_link.' }]);
});

test('a partial clone has its history left unread, since git would download it, and a part checkout is named', () => {
  const src = scratchRepo({ files: { 'a.md': 'a card\n', 'b/b.md': 'a card\n' } });
  src.git('config', 'uploadpack.allowFilter', 'true');
  const at = path.join(scratch('partial-'), 'part');
  execFileSync('git', ['clone', '-q', '--filter=blob:none', '--sparse', 'file://' + src.dir, at], { env: GIT_ENV });
  const args = ['card', '--repo', at, '--since-when'];
  const [use] = Object.values(ask(...args).card.repos);
  assert.equal(use.files, 1, 'only what is checked out');
  assert.match(use.first_use.unread, /partial clone/);
  assert.match(run(args), /\(part of it checked out\)/);
});

test('a word older than a shallow clone is not dated by its first commit', () => {
  const at = path.join(scratch('shallow-'), 'part');
  execFileSync('git', ['clone', '-q', '--depth=1', 'file://' + wt.dir, at], { env: GIT_ENV });
  const [use] = Object.values(ask('card', '--repo', at, '--since-when').card.repos);
  assert.match(use.first_use.unread, /in use before \d{4}-\d\d-\d\d, where this shallow clone's history begins/);
});
