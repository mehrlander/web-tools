import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { makeWindow, tick, until, withBase64 } from './bootstrap.mjs';
import { lift } from './lift.mjs';

const SRC = readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');
function harness(item = { name: 'readme.md', spec: { repo: 'other/repo', ref: 'abc1234', branch: 'feature/docs', path: 'docs/readme.md' } }, error = '') {
  const dom = new JSDOM('<body><iframe id="frame"></iframe><div id="empty"></div><main id="toss-data"></main></body>', { url: 'https://example.test/pages/toss-render.html?lib=viewer-code' });
  const win = dom.window, doc = win.document;
  // `order` is what a reader would see happen, `asked` the refs the viewer's code was loaded at.
  const calls = [], framed = [], order = [], asked = [];
  const host = { mount(root, opts) {
    calls.push(opts);
    root.innerHTML = '<article>File</article>';
    opts.onItem(item, item.spec?.ref || '');
    return { state: { error }, ready: tick().then(() => { order.push('file'); }), destroy() { root.replaceChildren(); } };
  } };
  const run = new Function('window', 'document', 'location', 'history', 'CustomEvent', 'URLSearchParams', 'dataRuntime', 'framed', 'order',
    `const frame=document.getElementById('frame'),empty=document.getElementById('empty'),dataRoot=document.getElementById('toss-data');
     let dataHost=null,dataSequence=0,dataRequest=null,tossLinkFn=null,forcedWidth=0,dataLookOff=null;
     const SELECTED={'mehrlander/web-tools':'viewer-code'}, DATA_VIEWER_REPO='mehrlander/web-tools';
     const setFavicon=()=>{},clearMark=()=>{},adoptSubjectIcon=()=>{},baseIcon='',applyWidth=()=>{};
     let cancelIconWatch=null; const parse=a=>window.RepoAddress?.parse(a);
     const refForIn=(E,I,repo)=>E[repo]||'',dataViewerRef=()=> 'main';
     const splitFrag=v=>{const i=v.indexOf('#');return i<0?[v,'']:[v.slice(0,i),v.slice(i+1)]};
     const showAddress=async addr=>{framed.push(addr);window.__tossSurface=null;};
     const applyDataLook=async()=>{order.push('markers');};
     const absUrl=frag=>'https://example.test/pages/toss-render.html?lib=viewer-code'+frag;
     const gzipB64=async text=>'encoded-payload',showEmpty=message=>{throw Error(message)};
     const say=()=>{},note=()=>{};${/let turns = 0;\n.*\n/.exec(SRC)[0]}
     ${lift(SRC, 'clearDataView')}${lift(SRC, 'setSubject')}${lift(SRC, 'showFile')}${lift(SRC, 'showData')}
     return {showFile,showData,clearDataView,setWidth:v=>{forcedWidth=v;},request:()=>dataRequest,link:()=>tossLinkFn()};`);
  win.UrlParams = { withKey: (p,k,v) => { const q=new URLSearchParams(p);q.set(k,v);return q.toString(); } };
  const dataRuntime = async ref => { asked.push(ref); return { loader: { ref }, host }; };
  return { win, doc, calls, framed, order, asked, ...run(win, doc, win.location, win.history, win.CustomEvent, URLSearchParams, dataRuntime, framed, order) };
}

test('Toss mounts files into its own surface and keeps code and content refs distinct', async () => {
  const h = harness();
  await h.showFile('other/repo@feature/docs@abc1234:docs/readme.md', { fragment: 'base=main&item=readme.md' });
  assert.equal(h.win.__tossFrame, null);
  assert.equal(h.win.__tossSurface.win, h.win);
  assert.equal(h.win.__tossSurface.root.id, 'toss-data');
  assert.equal(h.win.__tossSurface.gh.ref, 'viewer-code');
  assert.deepEqual(h.asked, ['viewer-code'], 'the viewer\'s code is loaded at the selected version');
  assert.equal(h.win.__tossSubject.ref, 'abc1234');
  assert.equal(h.win.__tossSubject.branch, 'feature/docs');
  assert.equal(h.win.__tossSubject.via.path, 'pages/toss-render.html');
  assert.equal(h.win.__tossSubject.via.ref, 'viewer-code');
  assert.equal(h.doc.getElementById('frame').classList.contains('hidden'), true);
  assert.equal(h.calls[0].base, 'main');
  assert.equal(h.calls[0].item, 'readme.md');
  h.calls[0].onAddress('another.md');
  assert.match(h.win.location.hash, /item=another.md/);
  assert.match(await h.link(), /base=main/);
  h.clearDataView();
  assert.equal(h.win.__tossSurface, null);
});

// Beside the address, a walkthrough's keys start it once for the shell and once for the document.
test('a document\'s address holds its walkthrough before the shell\'s files are asked for', async () => {
  const h = harness();
  h.win.history.replaceState(null, '', '#data=other/repo:readme.md&look=261226-abc123');
  const shown = h.showFile('other/repo:readme.md', { fragment: 'look=261226-abc123' });
  assert.equal(h.win.location.hash, '#data=other/repo:readme.md#look=261226-abc123');
  await shown;
});

test('a read refused after the document is up leaves it there, and one before it does not', async () => {
  const h = harness();
  let keeps = () => false;
  h.win.ghAuth = { onFail: (fn) => { keeps = fn; } };
  const shown = h.showFile('other/repo:readme.md');
  assert.equal(keeps(), false, 'the document itself still asks for a token');
  await shown;
  assert.equal(keeps(), true);
  h.clearDataView();
  assert.equal(keeps(), false, 'nor does the next document inherit it');
});

test('an inline envelope item remains local and pasted links stay distinct from HTML gz links', async () => {
  const h = harness({ name: 'inline.md', spec: null });
  await h.showData('# Local');
  assert.equal(h.win.__tossSubject.local, true);
  assert.equal(h.win.__tossSubject.repo, undefined);
  assert.match(await h.link(), /#data=inline#gz=encoded-payload/);
  assert.equal(h.calls[0].text, '# Local');
});

test('the data route invokes the direct viewer and specialized routes retain their dispatch', async () => {
  const log = [], framed = [];
  const fn = new Function('showFile', 'showAddress', 'TOSS_ROUTES', 'splitFrag',
    `const showEmpty=()=>{},window={},SELECTED={},refForIn=()=>'',history={replaceState(){}},location={pathname:'',search:''},absUrl=v=>v;
     let tossLinkFn; ${/let turns = 0;\n.*\n/.exec(SRC)[0]}${lift(SRC, 'showRoute')} return showRoute`);
  const show = fn((src,opts)=>log.push({src,opts}), async addr=>framed.push(addr),
    {data:{}, inspection:{repo:'mehrlander/web-tools', ref:'main', path:'pages/inspection.html'}}, v=>v.split('#'));
  await show('data', 'other/repo:rows.csv#item=2');
  assert.deepEqual(framed, []);
  await show('inspection', 'other/repo:notes.md#item=2');
  assert.deepEqual(log, [{src:'other/repo:rows.csv',opts:{fragment:'item=2'}}]);
  assert.deepEqual(framed, ['mehrlander/web-tools@main:pages/inspection.html?src=other%2Frepo%3Anotes.md#item=2'], 'a route with a page of its own opens that page');
});

test('legacy Data View URLs forward payload, item, comparison, and viewer selection', () => {
  const html = readFileSync(new URL('../../pages/data-view.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  let next;
  new Function('location', 'URL', 'URLSearchParams', script)({
    href: 'https://example.test/pages/data-view.html?src=other/repo@source:docs/a.md&use=viewer-code&base=main#item=a.md',
    search: '?src=other/repo@source:docs/a.md&use=viewer-code&base=main', hash:'#item=a.md', replace:url=>{next=new URL(url)},
  }, URL, URLSearchParams);
  assert.equal(next.pathname, '/pages/toss-render.html');
  assert.equal(next.searchParams.get('lib'), 'viewer-code');
  assert.match(next.hash, /^#data=other\/repo@source:docs\/a.md#/);
  assert.match(next.hash, /item=a.md/);
  assert.match(next.hash, /base=main/);
});

test('a forced width frames the unified host and actual width returns to the direct surface', async () => {
  const h = harness();
  h.setWidth(390);
  await h.showFile('other/repo:docs/readme.md', { fragment: 'base=main&item=readme.md' });
  assert.equal(h.calls.length, 0, 'the outer viewer runtime is not loaded for a forced viewport');
  assert.equal(h.framed[0], 'mehrlander/web-tools@viewer-code:pages/toss-render.html#data=other/repo:docs/readme.md#base=main&item=readme.md');
  h.win.__tossDataAddress('second.md');
  assert.match(h.win.location.hash, /item=second.md/);
  h.setWidth(0);
  await h.showFile('other/repo:docs/readme.md', { fragment: 'base=main&item=second.md' });
  assert.equal(h.win.__tossSurface.root.id, 'toss-data');
  assert.equal(h.calls[0].item, 'second.md');
});

test('revealing a frame reapplies the requested width after a direct file surface', () => {
  const dom = new JSDOM('<body><iframe id="frame" class="hidden"></iframe><div id="empty"></div><main id="toss-data"></main></body>');
  const win = dom.window, doc = win.document;
  Object.defineProperties(doc.documentElement, {
    clientWidth: { value: 1280 }, clientHeight: { value: 900 },
  });
  win.__tossSurface = { root: doc.getElementById('toss-data') };
  const run = new Function('window', 'document', `
    const frame=document.getElementById('frame'), empty=document.getElementById('empty'), dataRoot=document.getElementById('toss-data');
    const forcedWidth=390, focusFrame=()=>{}, refocusFrame=()=>{}, clearDataView=()=>{window.__tossSurface=null;};
    ${lift(SRC, 'applyWidth')}${lift(SRC, 'reveal')}
    reveal();`);
  run(win, doc);
  assert.equal(doc.getElementById('frame').style.width, '390px');
  assert.equal(doc.getElementById('frame').classList.contains('hidden'), false);
  assert.equal(win.__tossWidthNow, 390);
  assert.equal(doc.body.style.overflow, 'hidden');
});


test('pasted file remounts reuse one canonical gz payload', async () => {
  const h = harness({ name: 'inline.md', spec: null });
  await h.showData('# Local');
  const request = h.request();
  assert.equal(request.options.text, undefined);
  assert.equal(request.options.gz, '');
  await h.showFile(request.src, request.options);
  assert.equal((await h.link()).match(/gz=/g).length, 1);
  assert.equal(h.calls[1].text, undefined);
  assert.equal(h.calls[1].gz, 'encoded-payload');
});

test('legacy addressed reader queries use fragment-first item and comparison inputs', () => {
  const parse = new Function('URLSearchParams', lift(SRC, 'legacyFileOptions') + ';return legacyFileOptions;')(URLSearchParams);
  const result = parse('src=query/repo:rows.csv&item=1&base=main&gz=query-payload&use=viewer', 'src=hash/repo:rows.csv&item=second.md&base=branch', '');
  assert.equal(result.src, 'hash/repo:rows.csv');
  const params = new URLSearchParams(result.options.fragment);
  assert.equal(params.get('item'), 'second.md');
  assert.equal(params.get('base'), 'branch');
  assert.equal(params.get('gz'), 'query-payload');
  assert.equal(result.options.codeRef, 'viewer');
  assert.equal(parse('item=3&base=main', '', 'pin').options.fragment, 'item=3&base=main');
});

test('direct look markers load after the content and write stops inside the route fragment', async () => {
  const file = harness();
  await file.showFile('other/repo:docs/readme.md');
  assert.deepEqual(file.order, ['file', 'markers']);
  const dom = new JSDOM('<body><article id="target">Read me</article></body>');
  const win = dom.window, loaded = [], writes = [], starts = [];
  win.Look = {
    fromHash: hash => { assert.match(hash, /^#show=target/);return [{at:'target'}]; },
    start: (steps, opts) => { starts.push({steps,opts});win.dispatchEvent(new win.CustomEvent('look:step', {detail:{i:1}})); },
  };
  const build = new Function('window','URLSearchParams', 'let dataSequence=3,dataLookOff=null;' + lift(SRC, 'applyDataLook') + ';return {applyDataLook,off:()=>dataLookOff()};');
  const h = build(win, URLSearchParams);
  await h.applyDataLook('show=target&stop=2', {load:async path=>loaded.push(path)}, 3, (key,value)=>writes.push({key,value}));
  assert.deepEqual(loaded, ['kits/land.js','kits/look.js']);
  assert.equal(starts[0].opts.from, 1);
  assert.equal(starts[0].opts.link, false);
  assert.deepEqual(writes, [{key:'stop',value:'2'}]);
  win.dispatchEvent(new win.CustomEvent('look:stop'));
  assert.deepEqual(writes[1], {key:'stop',value:''});
  h.off();
  win.dispatchEvent(new win.CustomEvent('look:step', {detail:{i:2}}));
  assert.equal(writes.length, 2);
});

test('direct Inspect links merge nested keys without losing payload or item state', () => {
  const build = new Function('URLSearchParams', 'dataRequest', 'absUrl', lift(SRC, 'dataLink') + ';return dataLink;');
  const base = fragment => 'https://example.test/pages/toss-render.html?lib=viewer-code' + fragment;
  const request = { src: '', options: { fragment: 'gz=payload_-&item=rows%26totals.csv&base=main&neighbor=a%25b' } };
  const link = build(URLSearchParams, request, base)({ show: 'component:viewer' });
  assert.match(link, /#data=inline%23/);
  const decoded = decodeURIComponent(new URL(link).hash.slice('#data='.length));
  const [source, fragment] = decoded.split('#');
  assert.equal(source, 'inline');
  const params = new URLSearchParams(fragment);
  assert.equal(params.get('gz'), 'payload_-');
  assert.equal(params.get('item'), 'rows&totals.csv');
  assert.equal(params.get('base'), 'main');
  assert.equal(params.get('neighbor'), 'a%b');
  assert.equal(params.get('show'), 'component:viewer');
  assert.equal(build(URLSearchParams, null, base)({ show: 'x' }), '');
  request.src = 'other/repo@branch@abc1234:docs/readme.md';
  assert.match(build(URLSearchParams, request, base)({ show: 'x' }), /#data=other\/repo@branch@abc1234:docs\/readme.md%23/);
});


// Use the real Look resolver and the same private contents API boundary as
// a saved walkthrough. Only file loading and layout are fixture equipment.
function storedFileLook({missing=false, delayed=false}={}) {
  const id='261211-abc123',path='looks/2026/12/'+id+'.json';
  const {window:win}=makeWindow({html:'<main id="toss-data"><h2>File heading</h2></main>',url:'https://example.test/pages/toss-render.html#data=other/repo@abc:readme.md%23look='+id});
  win.Element.prototype.getClientRects=function(){return [{}]};
  win.Element.prototype.animate=()=>({cancel(){}});win.scrollTo=()=>{};
  const style=win.getComputedStyle.bind(win);win.getComputedStyle=el=>style(el);
  const reads=[],writes=[],loads=[];let release;
  const record={id,intro:'Saved file review',session:'abcdef12-3456',made:'2026-12-11T03:00:00Z',steps:[{at:'text:File heading',say:'Read this section.'}]};
  function GH(conf){Object.assign(this,conf)}
  GH.prototype.get=async function(p,opts){
    reads.push({path:p,repo:this.repo,ref:this.ref,cache:opts?.cache});
    if(p!==path||missing){const error=Error('Fixture not found');error.status=404;throw error;}
    if(delayed)await new Promise(resolve=>{release=resolve});
    return {text:JSON.stringify(record)};
  };
  GH.prototype.load=async()=>{};
  win.GH=withBase64(GH);win.TOKEN='fixture';
  win.eval(readFileSync(new URL('../../lib/kits/look.js',import.meta.url),'utf8'));
  const build=new Function('window','document','URLSearchParams',`let dataSequence=3,dataLookOff=null;const dataRoot=document.getElementById('toss-data');${lift(SRC, 'applyDataLook')};return {applyDataLook,setSequence:n=>{dataSequence=n;},off:()=>dataLookOff?.()};`);
  const h=build(win,win.document,URLSearchParams);
  return {win,id,path,reads,writes,loads,...h,loader:{load:async p=>loads.push(p)},release:()=>release?.(),close(){h.off();win.Look.stop();win.close();}};
}
const pause=()=>new Promise(resolve=>setTimeout(resolve,20));
// Waits for the walkthrough's dock to say `text`.
const says=(h,text)=>until(()=>h.win.document.querySelector('[data-look="dock"]')?.textContent.includes(text),'the dock to say '+text);

test('saved file walkthroughs resolve the private record and retain intro, source and nested route ownership',async()=>{
  const h=storedFileLook(),before=h.win.location.hash;
  try{
    const starts=[],start=h.win.Look.start;h.win.Look.start=(steps,opts)=>{starts.push(opts);return start(steps,opts)};
    await h.applyDataLook('look='+h.id,h.loader,3,(key,value)=>h.writes.push({key,value}));
    await says(h,'Saved file review');
    assert.equal(h.reads.filter(r=>r.path===h.path).length,1);
    assert.deepEqual(h.reads[0],{path:h.path,repo:'mehrlander/web-tools-private',ref:'main',cache:'no-store'});
    assert.equal(h.win.document.querySelector('[data-look="dock"] [data-say]').textContent,'Saved file review');
    assert.equal(starts[0].source.short,'abcdef12');assert.equal(starts[0].look,h.id);assert.equal(starts[0].link,false);
    h.win.Look.go(1);await says(h,'Read this section.');
    assert.equal(h.win.document.querySelector('[data-look="dock"] [data-say]').textContent,'Read this section.');
    assert.equal(h.win.location.hash,before,'the file route remains the owner of its source and nested keys');
    assert.ok(h.writes.some(w=>w.key==='stop'&&w.value==='2'));
  }finally{h.close();}
});

test('a missing saved file walkthrough reports the failed lookup in the visible dock',async()=>{
  const h=storedFileLook({missing:true});
  try{await h.applyDataLook('look='+h.id,h.loader,3,()=>{});
    await says(h,'This walkthrough could not be loaded');
    assert.ok(h.win.document.querySelector('#toss-data h2'),'the file stays rendered');
  }finally{h.close();}
});

test('a late saved walkthrough response cannot start over a replacement file',async()=>{
  const h=storedFileLook({delayed:true});
  try{
    const pending=h.applyDataLook('look='+h.id,h.loader,3,(key,value)=>h.writes.push({key,value}));
    await until(()=>h.reads.some(r=>r.path===h.path),'the record to be asked for');
    h.setSequence(4);h.release();await pending;await pause();
    assert.equal(h.win.document.querySelector('[data-look="dock"]'),null);assert.deepEqual(h.writes,[]);
  }finally{h.close();}
});

test('carried file steps still resolve synchronously authored anchors without reading a saved record',async()=>{
  const h=storedFileLook();
  try{await h.applyDataLook('steps='+h.win.Look.encode([{at:'text:File heading',say:'Carried review'}]),h.loader,3,()=>{});await says(h,'Carried review');
    assert.equal(h.win.document.querySelector('[data-look="dock"] [data-say]').textContent,'Carried review');
    assert.equal(h.reads.filter(r=>r.path===h.path).length,0);
  }finally{h.close();}
});

test('a file keeps a visible walkthrough status when equipment cannot load',async()=>{
  const h=storedFileLook();
  try{h.win.Look=undefined;
    await h.applyDataLook('look='+h.id,{load:async()=>{throw Error('Fixture equipment unavailable')}},3,()=>{});
    assert.match(h.win.document.querySelector('[data-data-look-error]').textContent,/walkthrough could not be opened.*equipment unavailable/);
    assert.ok(h.win.document.querySelector('#toss-data h2'));
  }finally{h.off();h.win.close();}
});

test('a viewer that did not load is asked for again', async () => {
  const SRC2 = readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');
  let loads = 0, up = false;
  const window = { gh: { load: async () => {} }, Alpine: { directive() {} }, DataViewHost: 'host' };
  // own way: the case is a library file that does not load, and fakeGH answers reads
  window.GH = class { async load() { loads++; if (!up) throw new Error('503'); } };
  const dataRuntime = new Function('window', 'bring', `const dataRuntimes = new Map(), DATA_VIEWER_REPO = 'o/r', SELECTED = {}, refForIn = () => '', savedToken = () => '', refusal = async () => '';
    ${lift(SRC2, 'dataRuntime').replace(/import\(/g, 'bring(')} return dataRuntime;`)(window, async () => {});
  await assert.rejects(dataRuntime('main'), /503/);
  up = true;
  assert.equal((await dataRuntime('main')).host, 'host');
  const were = loads;
  await dataRuntime('main');
  assert.equal(loads, were, 'and once it is in, it is kept');
});

test('a missing inquiry record named by its Markdown opens the record\'s page, and any other missing file says so', async () => {
  const h = harness(undefined, 'GitHub Error 404'), went = [];
  h.win.RepoAddress = { parse: (a) => ({ path: a.split(':')[1] }) };
  h.win.__tossNavigate = (a) => went.push(a);
  await h.showFile('o/r:inquiries/tiles-ab12cd.md');
  assert.deepEqual(went, ['mehrlander/web-tools:pages/inquiry.html#gh=o/r:inquiries/tiles-ab12cd.md']);
  for (const other of ['o/r:inquiries/materials/tiles.md', 'o/r:docs/a.md']) await assert.rejects(h.showFile(other), /404/, other);
  assert.equal(went.length, 1);
});
