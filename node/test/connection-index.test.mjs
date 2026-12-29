// A link occurrence, a neighbor and a missing destination are different counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeShell } from './shell.mjs';

const win = {};
new Function('window', readFileSync(new URL('../../lib/kits/connection-index.js', import.meta.url), 'utf8'))(win);
const {read, url} = win.ConnectionIndex;

test('only a complete chat address opens a Claude conversation', () => {
  const id = '12345678-90ab-cdef-1234-567890abcdef';
  assert.equal(url('chat:' + id, 'chat'), 'https://claude.ai/chat/' + id);
  assert.equal(url('chat:' + id, 'external'), '');
  for (const key of ['chat:?', 'chat:../settings', 'chat:' + id + '?next=oops', 'file:' + id])
    assert.equal(url(key, 'chat'), '');
});

test('External documents require a complete HTTPS address without credentials', () => {
  const doc = 'https://example.org/notes?packageID=240';
  assert.equal(url(doc, 'external'), doc);
  for (const key of ['https://', 'http://example.org', '//example.org', 'https://a:b@example.org', 'https://example.org/invalid path', doc.padEnd(120, 'a')])
    assert.equal(url(key, 'external'), '');
});

test('Connections keeps repeated and reciprocal references, with missing paths out of the graph', () => {
  const model = read({schema:'connected-web-map/1', nodes:[
    ['web-tools-private:inquiries/example.md','inquiry','An example'],
    ['home:doc.md','file:md','Explanation'], ['home:absent.md','file:md',''], ['home:alone.csv','file:csv','']],
    links:[[0,1,1,'Related','direct','explains'],[0,1,2,'prose','direct',''],[1,0,2,'prose','moved',''],[0,2,2,'prose','missing','']],
    isolated:[3]});
  const [a,b] = model.nodes;
  assert.deepEqual(model.neighbors(a),[{node:b,incoming:1,outgoing:2,first:model.edges[0],reasons:{outgoing:['explains']}}]);
  assert.deepEqual(model.neighbors(b)[0].reasons,{incoming:['explains']});
  assert.equal(model.missing.length,1);
  assert.equal(model.partition(model.ranked,'role').pairs[0].count,3);
  assert.equal(model.ranked.length,2);
  assert.equal(model.isolated[0].key,'home:alone.csv');
  assert.equal(model.byKey.get(b.key), b);
  assert.match(url(a.key,a.kind), /view=inquiries&item=example$/);
  assert.match(url(a.key.replace('.md', '.json'),a.kind), /view=inquiries&item=example$/);
  assert.match(url('home:notes/a & b.md','file:md'),/file=notes%2Fa%20%26%20b.md/);
  assert.equal(url('javascript:bad','external'),'');
});

test('A call the code map and a registry both report counts once, from caller to called, and names both', () => {
  const m = read({schema:'connected-web-map/1', nodes:[['web-tools:a.sh','file:script',''],['web-tools:b.mjs','file:script',''],['web-tools:c.yml','file:other','']],
    links:[[1,0,1,'registry harness.callers','direct',''],[0,1,1,'code-map calls','direct',''],[1,2,1,'registry harness.callers','direct','']], isolated:[]});
  assert.deepEqual(m.edges.map(e => [e.a.key,e.b.key,e.field,e.also]),
    [['web-tools:a.sh','web-tools:b.mjs','code-map calls','registry harness.callers'],['web-tools:b.mjs','web-tools:c.yml','registry harness.callers',undefined]]);
  assert.equal(m.nodes[0].count,1);
});

test('An item counts each linked item once, by type, and a related pair counts once with both sides\' reasons', () => {
  const m = read({schema:'connected-web-map/1', nodes:[
    ['web-tools-private:inquiries/a.md','inquiry','A'],['web-tools-private:inquiries/b.md','inquiry','B'],['home:doc.md','file:md','Doc']],
    links:[[0,1,1,'inquiry ## Related','direct','what B covers'],[1,0,1,'inquiry ## Related','direct','what A covers'],[0,2,2,'prose','direct',''],[0,2,2,'prose','direct',''],[0,0,2,'prose','direct',''],[1,2,2,'prose','direct','']],
    isolated:[]});
  const [a,b] = m.nodes;
  assert.equal(a.linked,2);
  assert.deepEqual(a.kinds,{Inquiries:1,Markdown:1});
  assert.equal(m.neighbors(a).length,a.linked);
  const pairs = m.related(new Map([[a.key,{}],[b.key,{}]]));
  assert.equal(pairs.length,1);
  assert.deepEqual(pairs[0].why,{[a.key]:'what B covers',[b.key]:'what A covers'});
  assert.equal(m.related(new Map([[a.key,{}]])).length,0);
});

test('Map preserves its selection between graph and links, clearing the address outside Connections', async () => {
  const {shell,win} = makeShell({search:'?view=map&tab=links&groupby=type&matchwords=a%20b&focus=home%3Adoc.md'});
  win.TOKEN='fixture';
  await shell.routeFromUrl(shell.parseUrl());
  assert.equal(shell.mapTab,'links');
  assert.equal(shell.mapCtx.focus,'home:doc.md');
  shell.goMapTab('connections');
  assert.equal(shell.deepLinkParams().get('focus'),'home:doc.md');
  assert.equal(shell.deepLinkParams().get('groupby'),'type');
  assert.equal(shell.deepLinkParams().get('matchwords'),'a b');
  shell.goMapTab('structure');
  assert.equal(shell.deepLinkParams(new URLSearchParams('groupby=type&matchwords=a')).has('groupby'),false);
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

test('Subjects can share a source. Expansion takes one step, independent of reference order or missing targets', () => {
  const m = read({schema:'connected-web-map/1',refs:{home:'ref'},nodes:[
    ['home:chron/chat-threads/tools.md','thread','Tools'],
    ['home:chron/chat-threads/other.md','thread','Other'],
    ['home:projects/lab/field-notes.md','file:md','Report'],
    ['home:tracker/tasks/test.md','task','Check'],
    ['home:gone.md','file:md','Gone'],
    ['find:s','find','Evidence'],
    ['home:user-calls/one.json','user-call','Choose']],
    links:[[2,3,2,'Markdown link','direct'],[3,5,1,'find','direct'],[0,2,2,'thread manifest link','direct'],
      [1,2,2,'thread manifest link','direct'],[0,4,2,'thread manifest link','missing'],[6,3,1,'decision','direct']],isolated:[]});
  const [a,b,c,d,e,f,g] = m.nodes;
  assert.equal(m.membership.get(c).length,2);
  assert.equal(m.scope(a.key).direct,2);
  const expanded=m.scope(a.key,'',true);
  assert.equal(expanded.members.has(d),true);
  assert.equal(expanded.members.has(f),false);
  assert.equal(expanded.members.has(e),false);
  assert.equal(m.scope('','field notes | choose').direct,2);
  assert.equal(m.scope('missing').items.length,0);
  assert.equal(m.partition(m.ranked,'project').buckets.get('lab')[0],c);
  assert.equal(m.partition(m.ranked,'repo').covered.length,5);
  assert.equal(m.partition(m.ranked,'type').buckets.get('Tasks')[0],d);
  assert.equal(d.role,'Work');
  assert.equal(g.role,'Decisions');
  assert.equal(m.partition(m.scope(a.key).items,'role').pairs[0].count,1);
});

test('Shared subjects count distinct items per unordered pair, keeping thread pages and excluding missing or inferred matches', () => {
  const t = 'thread manifest link';
  const m = read({schema:'connected-web-map/1',nodes:[
    ['a','thread','A'],['b','thread','B'],['c','thread','C'],['d','thread','D'],
    ['doc','file:md','Shared'],['absent','file:md','Missing'],['unrelated','file:md','A and B']],
    links:[[1,4,2,t,'direct'],[0,4,2,t,'direct'],[0,4,2,t,'moved'],[2,4,2,t,'direct'],
      [1,0,2,t,'direct'],[1,5,2,t,'missing'],[0,5,2,t,'missing'],[3,4,2,'Markdown link','direct'],
      [0,6,2,'Markdown link','direct'],[1,6,2,'Markdown link','direct']],isolated:[]});
  const {pairs,subjects,shared} = m.overlap;
  assert.deepEqual(shared.map(i => i.node.key),['doc','a']);
  assert.deepEqual(shared[0].parents.map(t => t.key),['a','b','c']);
  assert.deepEqual(pairs.map(p => [p.a.key,p.b.key,p.items.length]),[['a','b',2],['a','c',1],['b','c',1]]);
  assert.equal(subjects.get('c').items.length,1);
  assert.equal(subjects.get('d').pairs.length,0);
  assert.equal(subjects.get('a').pairs[0],subjects.get('b').pairs[0]);
  assert.equal(m.scope('a','',true).members.has(m.nodes[6]),true);
  assert.equal(m.scope('','unrelated').direct,1);
});

test('A folder README reaches its unlinked file without counting as a written reference', () => {
  const m = read({schema:'connected-web-map/1',nodes:[
    ['home:lab/README.md','file:md','Lab'],['home:lab/a.csv','file:csv',''],['home:b.md','file:md','B']],
    links:[[2,0,2,'Markdown link','direct','']],isolated:[1],folders:[[0,1]]});
  const [lab,file,b] = m.nodes;
  assert.deepEqual(m.neighbors(file).map(r => [r.node,r.first.field]),[[lab,'folder README']]);
  assert.deepEqual(m.neighbors(lab).map(r => r.node),[b]);
  assert.equal(file.count,0);
  assert.equal(m.edges.length,1);
  assert.deepEqual(m.ranked.includes(file),false);
});

test('A program opens on its own view, from its name or its charter', () => {
  const open = 'https://mehrlander.github.io/web-tools/app/?view=program&program=domain';
  assert.equal(url('program:domain','program'),open);
  assert.equal(url('web-tools-private:programs/domain/README.md','file:md'),open);
  assert.equal(url('program:?','program'),'');
  assert.match(url('web-tools-private:programs/domain/bake-offs/README.md','file:md'),/view=files&file=/);
});
