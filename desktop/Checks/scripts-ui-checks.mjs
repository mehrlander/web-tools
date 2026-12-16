import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {JSDOM} from 'jsdom';

const source = readFileSync(new URL('../phone/scripts.js',import.meta.url),'utf8');
let checks = 0;
const check = (condition,message) => { assert.ok(condition,message); checks++; };
const scriptId = '11111111-1111-4111-8111-111111111111';
const revision = 'a'.repeat(64), createdAt = new Date().toISOString();
const malicious = '<img src=x onerror="alert(1)"> & </textarea><script>alert(2)</script>';
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };
const script = {id:scriptId,name:'Inspect machine',revision,updatedAt:createdAt,script:'Get-Date',workingRoot:'home',workingPath:'',timeoutSeconds:300};

async function fixture() {
  const dom = new JSDOM('<!doctype html><div id="connection"></div><section id="scripts-view"></section>',{url:'https://fixture.example.ts.net/#view=scripts',runScripts:'outside-only',pretendToBeVisual:true});
  const w = dom.window, document = w.document;
  w.AbortController = AbortController; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  Object.defineProperty(w.crypto,'randomUUID',{value:randomUUID});
  const requests = [], timers = new Map(), runs = new Map(); let sequence = 0, offline = false, uncertain = false, deny = false, current = structuredClone(script), saved = 0, createCount = 0, imported = malicious, importedBytes, holdStart, holdScript;
  w.setTimeout = (fn,ms) => { timers.set(++sequence,{fn,ms}); return sequence; }; w.clearTimeout = id => timers.delete(id);
  const response = (value,status = 200) => ({ok:status >= 200 && status < 300,status,headers:{get:() => ''},json:async () => structuredClone(value)});
  w.fetch = async (path,options = {}) => {
    const method = options.method || 'GET'; requests.push({path,method,body:options.body && JSON.parse(options.body),headers:options.headers});
    if (offline) throw Error('Offline');
    if (deny) return response(null,403);
    if (path.startsWith('/api/v1/files/content?')) return {...response(null),text:async () => imported,...(importedBytes ? {body:new ReadableStream({start(controller){controller.enqueue(importedBytes);controller.close();}})} : {})};
    if (path === '/api/v1/scripts' && method === 'GET') return response({schemaVersion:1,available:true,observedAt:createdAt,scripts:[current],workingRoots:[{key:'home',label:'Home'},{key:'gh',label:'Repositories'},{key:'outputs',label:'Assistant outputs'}],maxScriptBytes:65536});
    if (path === '/api/v1/scripts/' + scriptId && method === 'GET') { if (holdScript) await holdScript; return response(current); }
    if (path === '/api/v1/scripts' && method === 'POST') {
      const value = JSON.parse(options.body); saved++; current = {...current,...value,id:scriptId,revision}; delete current.expectedRevision;
      return response({script:current});
    }
    if (path === '/api/v1/script-runs') return response({schemaVersion:1,available:true,observedAt:createdAt,runs:[...runs.values()]});
    if (path === '/api/v1/scripts/' + scriptId + '/runs' && method === 'POST') {
      const value = JSON.parse(options.body);
      if (uncertain) throw Error('Response lost');
      if (!runs.has(value.requestId)) {
        createCount++;
        runs.set(value.requestId,{id:value.requestId,scriptId,scriptName:current.name,revision,createdAt,startedAt:createdAt,status:'running',stdout:malicious,stderr:'',timeoutSeconds:current.timeoutSeconds,workingRoot:current.workingRoot,workingPath:current.workingPath,script:current.script});
      }
      if (holdStart) await holdStart;
      return response({run:runs.get(value.requestId),replayed:false},202);
    }
    const cancel = path.match(/^\/api\/v1\/script-runs\/([^/]+)\/cancel$/);
    if (cancel && method === 'POST') { const run = runs.get(cancel[1]); run.status = 'cancelled'; run.finishedAt = new Date().toISOString(); return response({run}); }
    const runPath = path.match(/^\/api\/v1\/script-runs\/([^/]+)$/);
    if (runPath) return runs.has(runPath[1]) ? response(runs.get(runPath[1])) : response(null,404);
    throw Error('Unexpected request ' + method + ' ' + path);
  };
  let scroll = 0;
  w.scrollTo = () => {};
  w.NowViews = {scrollPosition:() => scroll,scrollTo:value => { scroll = value; },setView:value => { w.history.replaceState(null,'','#view=' + value); w.NowScripts.setActive(value === 'scripts'); }};
  w.eval(source);
  const click = selector => { const target = document.querySelector(selector); assert.ok(target,selector); target.click(); };
  const enter = (field,value) => { const target = document.querySelector(`[data-sc-field="${field}"]`); assert.ok(target); target.value = value; target.dispatchEvent(new w.Event('input',{bubbles:true})); };
  const visible = value => Object.defineProperty(document,'hidden',{value:!value,configurable:true});
  visible(true);
  return {w,document,requests,runs,timers,click,enter,visible,get saved(){return saved;},get createCount(){return createCount;},set offline(value){offline=value;},set uncertain(value){uncertain=value;},set deny(value){deny=value;},set imported(value){imported=value;},set importedBytes(value){importedBytes=value;},set holdStart(value){holdStart=value;},set holdScript(value){holdScript=value;},get current(){return current;}};
}

const f = await fixture();
f.w.NowScripts.setActive(true); await flush();
check(f.requests.every(request => request.method === 'GET'),'Opening Scripts only reads local metadata.');
check(f.document.querySelector('[role=tablist]').classList.contains('h-8'),'Scripts and History share one compact 32px segmented row.');
check(f.document.querySelectorAll('[role=tablist]').length === 1,'The Scripts view has no nested tab group.');
check(f.document.body.textContent.includes('Runs on Lenovo as your Windows account'),'The execution identity is visible beside the local script catalog.');
check(!f.document.querySelector('#scripts-view [style*=overflow]'),'The module adds no separate scrolling output container.');
f.click('[data-sc-script]'); await flush();
check(f.document.querySelector('[data-sc-field=script]').value === 'Get-Date','A saved script opens for review before running.');
check(f.document.querySelector('[data-sc-start]').classList.contains('bg-emerald-700') && !f.document.querySelector('[data-sc-start]').classList.contains('bg-white'),'The primary Run action has one background class, preserving readable contrast.');
check(f.requests.every(request => request.method === 'GET'),'Opening a saved script does not execute or save it.');
f.enter('script',malicious);
check(!f.document.querySelector('#scripts-view img, #scripts-view script'),'Script text remains text inside the editor.');
check(f.document.querySelector('[data-sc-start]').textContent === 'Save and run','A changed script explicitly offers saving the reviewed version before running.');
f.click('[data-sc-start]'); await flush();
check(f.saved === 1 && f.createCount === 1,'One deliberate tap saves and starts exactly one run.');
const posts = f.requests.filter(request => request.method === 'POST');
check(posts.every(request => request.headers['X-WebTools-Action'] === '1' && request.headers['Content-Type'] === 'application/json'),'Save and Run use the same-origin action header and JSON bodies.');
check(posts[0].body.expectedRevision === revision && posts[0].body.script === malicious,'Saving preserves the reviewed script and the expected saved revision.');
check(posts[1].body.revision === revision && /^[a-f0-9-]{36}$/.test(posts[1].body.requestId),'Starting uses an immutable revision and a unique request identifier.');
check(f.document.querySelector('pre').textContent === malicious && !f.document.querySelector('#scripts-view img, #scripts-view script'),'Live output is escaped without losing the original text.');
check(f.w.location.hash.includes('run='),'A run detail has its own in-app route.');
check([...f.timers.values()].some(timer => timer.ms === 2000),'An active run updates on a two-second visible-page schedule.');
f.click('[data-sc-cancel]'); await flush();
const stop = f.requests.find(request => request.path.endsWith('/cancel'));
check(stop?.method === 'POST' && stop.body === undefined && stop.headers['X-WebTools-Action'] === '1','Stopping is a deliberate empty-body action against one owned run.');
check(f.document.body.textContent.includes('Cancelled'),'Cancellation displays the returned run state.');
f.click('[data-sc-back]'); await flush();
check(f.document.querySelectorAll('[data-sc-run]').length === 1,'History retains the completed run for review.');
f.offline = true; f.w.dispatchEvent(new f.w.Event('offline'));
f.click('[data-sc-run]'); await flush();
f.offline = false; await f.w.NowScripts.refresh(); await flush();
f.click('[data-sc-tab=scripts]'); await flush(); f.click('[data-sc-script]'); await flush();
f.offline = true; f.w.dispatchEvent(new f.w.Event('offline'));
check(f.document.querySelector('[data-sc-start]').disabled && f.document.querySelector('[data-sc-save]').disabled,'Going offline disables execution and mutations without removing the reviewed text.');
check(f.document.querySelector('[data-sc-field=script]').value === malicious,'Offline state preserves the editor contents.');
const beforeHidden = f.requests.length;
f.visible(false); f.document.dispatchEvent(new f.w.Event('visibilitychange')); await f.w.NowScripts.refresh(); await flush();
check(f.requests.length === beforeHidden,'A hidden phone page stops polling while Lenovo owns the run.');
f.w.NowScripts.setActive(false);

const g = await fixture(); g.w.NowScripts.setActive(true); await flush();
await g.w.NowScripts.openFromFile('outputs','scripts/check.ps1','check.ps1'); await flush();
check(g.document.querySelector('[data-sc-field=script]').value === malicious,'A .ps1 import opens the exact script as editable text.');
check(g.document.querySelector('[data-sc-field=workingRoot]').value === 'outputs' && g.document.querySelector('[data-sc-field=workingPath]').value === 'scripts','An imported script keeps the source folder as its working context.');
check(g.requests.every(request => request.method === 'GET'),'Importing a file never runs or saves it.');
g.imported = 'a'.repeat(65537); await g.w.NowScripts.openFromFile('outputs','large.ps1','large.ps1');
check(g.document.body.textContent.includes('64 KB limit'),'Oversized imports are rejected before they become runnable drafts.');
g.importedBytes = new Uint8Array([255,254,...Buffer.from('"Hello Ω"','utf16le')]);
await g.w.NowScripts.openFromFile('outputs','unicode.ps1','unicode.ps1');
check(g.document.querySelector('[data-sc-field=script]').value === '"Hello Ω"','A Windows PowerShell UTF-16 script with a byte-order mark is imported without altering its characters.');
g.importedBytes = new Uint8Array([195,40]);
await g.w.NowScripts.openFromFile('outputs','invalid.ps1','invalid.ps1');
check(g.document.body.textContent.includes('Save the script as UTF-8 or UTF-16'),'An unsupported script encoding produces an actionable import message.');
g.w.NowScripts.setActive(false);

const h = await fixture(); h.w.NowScripts.setActive(true); await flush(); h.click('[data-sc-script]'); await flush();
h.uncertain = true; h.click('[data-sc-start]'); await flush();
const pendingId = h.w.NowScripts.state().pendingRequestId;
check(!!pendingId && h.document.body.textContent.includes('unconfirmed'),'A lost start response is shown as unconfirmed instead of claiming failure or success.');
check(h.document.querySelector('[data-sc-field=script]').disabled,'The reviewed script stays locked while its execution request remains unconfirmed.');
const startRequests = () => h.requests.filter(request => request.path.endsWith('/runs') && request.method === 'POST');
check(startRequests().length === 1,'The module never automatically retries an uncertain execution request.');
await h.w.NowScripts.refresh(); await flush();
check(startRequests().length === 1,'Polling does not replay a run request.');
h.uncertain = false; h.click('[data-sc-retry]'); await flush();
check(startRequests().length === 2 && startRequests().every(request => request.body.requestId === pendingId),'The explicit retry uses the original request ID.');
check(h.createCount === 1 && !h.w.NowScripts.state().pendingRequestId,'A confirmed retry reveals one run and clears the uncertain state.');
h.w.NowScripts.setActive(false);

const i = await fixture(); i.w.NowScripts.setActive(true); await flush(); i.click('[data-sc-script]'); await flush();
i.deny = true; await i.w.NowScripts.refresh(); await flush();
check(i.document.querySelector('[data-sc-start]').disabled && i.document.querySelector('#connection').textContent === 'Access unavailable','An access denial disables script execution and identifies the access problem.');
i.w.NowScripts.setActive(false);

const j = await fixture(); j.w.NowScripts.setActive(true); await flush(); j.click('[data-sc-script]'); await flush();
let releaseStart; j.holdStart = new Promise(resolve => { releaseStart = resolve; });
const originRoute = j.w.location.hash; j.click('[data-sc-start]'); await flush();
const inFlightId = j.w.NowScripts.state().pendingRequestId;
check(j.document.querySelector('[data-sc-back]').disabled && [...j.document.querySelectorAll('[data-sc-tab]')].every(node => node.disabled),'In-view Back and tabs stay disabled until a mutation response arrives.');
check(j.document.querySelector('[data-sc-field=script]').disabled,'An in-flight run request locks the reviewed source fields.');
j.click('[data-sc-back]');
check(j.w.NowScripts.state().screen === 'editor' && j.w.NowScripts.state().busy,'Tapping Back during a run request cannot replace the pending editor.');
j.w.NowScripts.setActive(false); j.w.history.replaceState(null,'','#view=files');
releaseStart(); await flush();
check(j.w.location.hash === '#view=files' && j.w.NowScripts.state().runId === inFlightId && !j.w.NowScripts.state().pendingRequestId,'A run accepted while swiped away is retained without replacing the visible view route.');
j.w.history.replaceState(null,'',originRoute); j.w.NowScripts.setActive(true); await flush();
check(j.w.NowScripts.state().screen === 'run' && j.w.location.hash.includes('run=' + inFlightId),'Returning to the submission route reveals the run accepted while the view was inactive.');
check(j.requests.filter(request => request.method === 'POST' && request.path.endsWith('/runs')).length === 1,'Returning to an accepted background run does not submit another request.');
j.w.NowScripts.setActive(false);

const k = await fixture(); k.w.NowScripts.setActive(true); await flush(); k.click('[data-sc-script]'); await flush();
let releaseOther; k.holdStart = new Promise(resolve => { releaseOther = resolve; }); k.click('[data-sc-start]'); await flush();
k.w.NowScripts.setActive(false); k.w.history.replaceState(null,'','#view=files'); releaseOther(); await flush();
k.w.history.replaceState(null,'','#view=scripts&new=1'); k.w.NowScripts.setActive(true); await flush();
check(k.w.NowScripts.state().screen === 'editor' && k.document.querySelector('[data-sc-field=script]').value === '' && k.w.location.hash.includes('new=1'),'An explicit new-script deep link wins over a deferred run detail.');
k.w.NowScripts.setActive(false);

const l = await fixture(); l.w.NowScripts.setActive(true); await flush();
let releaseRead; l.holdScript = new Promise(resolve => { releaseRead = resolve; }); l.click('[data-sc-script]'); await flush();
l.click('[data-sc-new]'); releaseRead(); await flush();
check(l.document.querySelector('[data-sc-field=name]').value === '' && l.document.querySelector('[data-sc-field=script]').value === '' && l.w.location.hash.includes('new=1'),'A late script read cannot overwrite a subsequently opened new draft.');
l.w.NowScripts.setActive(false);

console.log(`${checks} Scripts UI checks passed.`);
