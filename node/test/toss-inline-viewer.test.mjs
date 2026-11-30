import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const source = readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');
const lift = name => {
  const found = source.match(new RegExp('\\n  (?:async )?function ' + name + '\\([^]*?\\n  \\}\\n'));
  assert.ok(found, name);
  return found[0];
};
function harness(item = { name: 'readme.md', spec: { repo: 'other/repo', ref: 'abc1234', branch: 'feature/docs', path: 'docs/readme.md' } }) {
  const dom = new JSDOM('<body><iframe id="frame"></iframe><div id="empty"></div><main id="toss-data"></main></body>', { url: 'https://example.test/pages/toss-render.html?lib=viewer-code' });
  const win = dom.window, doc = win.document;
  const calls = [], framed = [];
  const host = { mount(root, opts) {
    calls.push(opts);
    root.innerHTML = '<article>File</article>';
    opts.onItem(item, item.spec?.ref || '');
    return { state: { error: '' }, ready: Promise.resolve(), destroy() { root.replaceChildren(); } };
  } };
  const run = new Function('window', 'document', 'location', 'history', 'CustomEvent', 'URLSearchParams', 'runtime', 'framed',
    `const frame=document.getElementById('frame'),empty=document.getElementById('empty'),dataRoot=document.getElementById('toss-data');
     let dataHost=null,dataSequence=0,dataRequest=null,tossLinkFn=null,forcedWidth=0,dataLookOff=null;
     const SELECTED={'mehrlander/web-tools':'viewer-code'}, DATA_VIEWER_REPO='mehrlander/web-tools';
     const setFavicon=()=>{},clearMark=()=>{},adoptSubjectIcon=()=>{},baseIcon='',applyWidth=()=>{};
     let cancelIconWatch=null;
     const refForIn=(E,I,repo)=>E[repo]||'',dataViewerRef=()=> 'main';
     const splitFrag=v=>{const i=v.indexOf('#');return i<0?[v,'']:[v.slice(0,i),v.slice(i+1)]};
     const showAddress=async addr=>{framed.push(addr);window.__tossSurface=null;};
     const applyDataLook=async()=>{};
     const dataRuntime=async()=>runtime,absUrl=frag=>'https://example.test/pages/toss-render.html?lib=viewer-code'+frag;
     const gzipB64=async text=>'encoded-payload',showEmpty=message=>{throw Error(message)};
     ${lift('clearDataView')}${lift('setSubject')}${lift('showFile')}${lift('showData')}
     return {showFile,showData,clearDataView,setWidth:v=>{forcedWidth=v;},request:()=>dataRequest,link:()=>tossLinkFn()};`);
  win.UrlParams = { withKey: (p,k,v) => { const q=new URLSearchParams(p);q.set(k,v);return q.toString(); } };
  const runtime = { loader: { ref: 'viewer-code' }, host };
  return { win, doc, calls, framed, ...run(win, doc, win.location, win.history, win.CustomEvent, URLSearchParams, runtime, framed) };
}

test('Toss mounts files into its own surface and keeps code and content refs distinct', async () => {
  const h = harness();
  await h.showFile('other/repo@feature/docs@abc1234:docs/readme.md', { fragment: 'base=main&item=readme.md' });
  assert.equal(h.win.__tossFrame, null);
  assert.equal(h.win.__tossSurface.win, h.win);
  assert.equal(h.win.__tossSurface.root.id, 'toss-data');
  assert.equal(h.win.__tossSurface.gh.ref, 'viewer-code');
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

test('an inline envelope item remains local and pasted links stay distinct from HTML gz links', async () => {
  const h = harness({ name: 'inline.md', spec: null });
  await h.showData('# Local');
  assert.equal(h.win.__tossSubject.local, true);
  assert.equal(h.win.__tossSubject.repo, undefined);
  assert.match(await h.link(), /#data=inline#gz=encoded-payload/);
  assert.equal(h.calls[0].text, '# Local');
});

test('the data route invokes the direct viewer and specialized routes retain their dispatch', async () => {
  const log = [];
  const fn = new Function('showFile', 'showEmpty', 'TOSS_ROUTES', 'splitFrag', lift('showRoute') + ';return showRoute');
  const show = fn((src,opts)=>log.push({src,opts}),()=>{}, {data:{}}, v=>v.split('#'));
  await show('data', 'other/repo:rows.csv#item=2');
  assert.deepEqual(log, [{src:'other/repo:rows.csv',opts:{fragment:'item=2'}}]);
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
    const forcedWidth=390, focusFrame=()=>{}, clearDataView=()=>{window.__tossSurface=null;};
    ${lift('applyWidth')}${lift('reveal')}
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
  const parse = new Function('URLSearchParams', lift('legacyFileOptions') + ';return legacyFileOptions;')(URLSearchParams);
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
  const dom = new JSDOM('<body><article id="target">Read me</article></body>');
  const win = dom.window, loaded = [], writes = [], starts = [];
  win.Look = {
    fromHash: hash => { assert.match(hash, /^#show=target/);return [{at:'target'}]; },
    start: (steps, opts) => { starts.push({steps,opts});win.dispatchEvent(new win.CustomEvent('look:step', {detail:{i:1}})); },
  };
  const build = new Function('window','URLSearchParams', 'let dataSequence=3,dataLookOff=null;' + lift('applyDataLook') + ';return {applyDataLook,off:()=>dataLookOff()};');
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
  const build = new Function('URLSearchParams', 'dataRequest', 'absUrl', lift('dataLink') + ';return dataLink;');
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
