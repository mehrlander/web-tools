// A link occurrence, a neighbor and a missing destination are different counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeShell } from './shell.mjs';

const win = {};
new Function('window', readFileSync(new URL('../../lib/kits/connection-index.js', import.meta.url), 'utf8'))(win);
const {read, url} = win.ConnectionIndex;

test('Connections keeps repeated and reciprocal references, with missing paths out of the graph', () => {
  const model = read({schema:'connected-web-map/1', nodes:[
    ['web-tools-private:inquiries/example.md','inquiry','An example'],
    ['home:doc.md','file:md','Explanation'], ['home:absent.md','file:md',''], ['home:alone.csv','file:csv','']],
    links:[[0,1,1,'Related','direct','explains'],[0,1,2,'prose','direct',''],[1,0,2,'prose','moved',''],[0,2,2,'prose','missing','']],
    isolated:[3]});
  const [a,b] = model.nodes;
  assert.deepEqual(model.neighbors(a),[{node:b,incoming:1,outgoing:2,first:model.edges[0]}]);
  assert.equal(model.missing.length,1);
  assert.equal(model.chords[0].count,3);
  assert.equal(model.ranked.length,2);
  assert.equal(model.isolated[0].key,'home:alone.csv');
  assert.equal(model.byKey.get(b.key), b);
  assert.match(url(a.key,a.kind), /view=inquiries&item=example$/);
  assert.match(url('home:notes/a & b.md','file:md'),/file=notes%2Fa%20%26%20b.md/);
  assert.equal(url('javascript:bad','external'),'');
});

test('Map preserves its selection between graph and links, clearing the address outside Connections', async () => {
  const {shell,win} = makeShell({search:'?view=map&tab=links&focus=home%3Adoc.md'});
  win.TOKEN='fixture';
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.mapTab,'links');
  assert.equal(shell.mapCtx.focus,'home:doc.md');
  shell.goMapTab('connections');
  assert.equal(shell.deepLinkParams().get('focus'),'home:doc.md');
  shell.goMapTab('structure');
  assert.equal(shell.deepLinkParams(new URLSearchParams('focus=x')).has('focus'),false);
  assert.equal(shell.deepLinkParams().get('tab'),'structure');
  shell.goMap('');
  assert.equal(shell.mapTab,'connections');
  const old = makeShell({search:'?view=map&node=sessions'});
  old.win.TOKEN='fixture';
  await old.shell.routeFromUrl(old.shell.parseUrl());
  assert.equal(old.shell.mapTab,'structure');
  assert.equal(old.shell.mapCtx.node,'sessions');
});
