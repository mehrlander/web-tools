// pages/gist-editor.html: a new gist starts empty and private, and the open gist's
// text comes back when it is given up. New Gist and Save used to publish the text of
// the private gist that was open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { lift } from './lift.mjs';

const PAGE = readFileSync(path.join(repoRoot, 'pages/gist-editor.html'), 'utf8');
function open() {
  const sent = [], said = [];
  const req = async (at, o = {}) => {
    if (o.method) { sent.push([o.method, at, JSON.parse(o.body)]); return { id: 'new' }; }
    return at === '/gists' ? [{ id: 'mine' }] : /comments/.test(at) ? [] : { id: 'mine', history: [], files: { 'diary.md': { content: 'private words' } } };
  };
  const app = new Function('window', 'alert', lift(PAGE, 'gistApp') + 'return gistApp();')({ gh: { req } }, (m) => said.push(m));
  return { app, sent, said };
}

test('New Gist then Save sends nothing of the open gist, and asks for a name', async () => {
  const { app, sent, said } = open();
  await app.init();
  app.toggleNew();
  await app.save();
  assert.deepEqual([sent, said], [[], ['Needs a filename.']]);
  Object.assign(app.file, { name: 'a.md', content: 'new words' });
  await app.save();
  assert.deepEqual(sent, [['POST', '/gists', { description: '', public: false, files: { 'a.md': { content: 'new words' } } }]]);
  assert.equal(app.file.content, 'private words', 'the list opens on a gist again');
  app.toggleNew();
  assert.equal(app.file.content, '', 'the next new gist starts empty');
});

test('Cancel brings the open gist back, and New Gist the words begun', async () => {
  const { app, sent } = open();
  await app.init();
  app.file.content = 'private words, edited';
  app.toggleNew();
  Object.assign(app.file, { name: 'a.md', content: 'begun' });
  app.toggleNew();
  assert.deepEqual([app.isNew, app.file.name, app.file.content], [false, 'diary.md', 'private words, edited']);
  await app.save();
  assert.deepEqual(sent[0], ['PATCH', '/gists/mine', { files: { 'diary.md': { content: 'private words, edited' } } }]);
  app.toggleNew();
  assert.equal(app.file.content, 'begun');
});

test('a gist that arrives while a new one is being written does not replace the new one', async () => {
  const { app } = open();
  const opening = app.init();
  app.toggleNew();
  Object.assign(app.file, { name: 'a.md', content: 'begun' });
  await opening;
  assert.equal(app.file.content, 'begun');
  app.toggleNew();
  assert.equal(app.file.content, 'private words');
});
