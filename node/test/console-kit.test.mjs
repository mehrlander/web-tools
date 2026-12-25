// kits/console.js: what a log call leaves for the console panel to draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit, makeWindow } from './bootstrap.mjs';

const quiet = () => Object.fromEntries(['log', 'info', 'warn', 'error', 'debug', 'table', 'clear'].map(k => [k, () => {}]));

test('a logged table is kept as it was when it was logged', () => {
  const { window } = makeWindow(), con = quiet();
  window.__logText = (args) => args.map(String).join(' ');   // gh-api.js's, which a page has first
  loadKit('console', { window, console: con });
  const rows = [{ n: 1 }];
  con.table(rows, ['n']);
  rows[0].n = 2;
  const [entry] = con.history;
  assert.equal(entry.kind, 'table');
  assert.equal(JSON.stringify(entry.args), '[[{"n":1}],["n"]]');
  assert.equal(JSON.stringify(entry).includes('"n":2'), false, 'nothing in the entry follows the caller\'s rows');
});
