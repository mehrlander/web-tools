import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import vm from 'node:vm';
import {basename,extname} from 'node:path';

const handlers = new Map(), stores = new Map();
let network = 200, claimed = false, checks = 0;
const check = (value,message) => { assert.ok(value,message); checks++; };
const caches = {
  keys:async()=>[...stores.keys()], delete:async key=>stores.delete(key),
  open:async key=>{
    if (!stores.has(key)) stores.set(key,new Map());
    const entries=stores.get(key);
    return {put:async(path,response)=>entries.set(path,response),match:async path=>entries.get(path)?.clone()};
  }
};
const worker = vm.createContext({URL,Response,caches,fetch:async path=>{
  if (network === 'offline') throw new Error('Offline');
  return new Response(network === 200 ? 'Interface '+(typeof path === 'string' ? path : new URL(path.url).pathname) : 'Server response',{status:network});
},self:{location:{origin:'https://fixture.example.ts.net'},addEventListener:(name,fn)=>handlers.set(name,fn),skipWaiting:async()=>{},clients:{claim:async()=>{claimed=true;}}}});
vm.runInContext(readFileSync(new URL('../phone/sw.js',import.meta.url),'utf8'),worker);
async function lifecycle(name) { let job; handlers.get(name)({waitUntil:promise=>{job=promise;}}); await job; }
async function request(path,method='GET') {
  let response;
  handlers.get('fetch')({request:{url:new URL(path,'https://fixture.example.ts.net').href,method},respondWith:promise=>{response=promise;}});
  return response;
}
stores.set('another-app',new Map()); stores.set('web-tools-now-shell-old',new Map());
await lifecycle('install'); await lifecycle('activate');
check(claimed && stores.has('another-app') && !stores.has('web-tools-now-shell-old'),'Activation only removes this app’s older interface caches.');
const entries=[...stores].filter(([key])=>key.startsWith('web-tools-now-shell-')).flatMap(([,values])=>[...values.keys()]);
check(entries.includes('/') && entries.includes('/computer.js') && entries.every(key=>!key.startsWith('/api/')),'Only explicit interface assets enter Cache Storage.');
const companion=readFileSync(new URL('../Companion/Program.cs',import.meta.url),'utf8');
const project=readFileSync(new URL('../Companion/WebTools.Companion.csproj',import.meta.url),'utf8');
const linked=new Map();
for(const [,sources,target] of project.matchAll(/<Content Include="([^"]+)" Link="phone\/([^"]+)"/g))for(const source of sources.split(';')){
  const extension=extname(source),name=basename(source,extension),expanded=target.replaceAll('%(Filename)',name).replaceAll('%(Extension)',extension);
  linked.set('/'+expanded,new URL('../Companion/'+source,import.meta.url));
}
check(entries.every(path=>companion.includes('["'+path+'"]')),'Every mandatory offline asset has an explicit Companion route.');
check(project.includes('Include="../phone/**"') && entries.every(path=>existsSync(linked.get(path)||new URL('../phone/'+(path==='/'?'index.html':path.slice(1)),import.meta.url))),'Every mandatory offline asset exists in the build source or a packaged shared/vendor link.');
const shell=readFileSync(new URL('../phone/index.html',import.meta.url),'utf8');
const dependencies=[...shell.matchAll(/(?:src|href)="(\/[^"?#]+)"/g)].map(([,path])=>path);
check(dependencies.every(path=>entries.includes(path)),'Every local shell dependency is saved with the offline interface.');
check(await request('/api/v1/now') === undefined && await request('/api/v1/computer') === undefined && await request('/api/v1/results/example') === undefined,'Private API requests always bypass the worker.');
check(await request('/phone.js','POST') === undefined && await request('https://foreign.example/phone.js') === undefined,'Write requests and other origins bypass the interface worker.');
check(await request('/api/v1/devices') === undefined && await request('/api/v1/devices/stereo/mute','POST') === undefined,'Device observations and media controls bypass the worker without caching or offline replay.');
check(await request('/api/v1/repositories') === undefined && await request('/api/v1/repositories/all/fetch','POST') === undefined,'Repository observations and fetch actions bypass offline caching and replay.');
check(await request('/api/v1/scripts') === undefined && await request('/api/v1/script-runs') === undefined
  && await request('/api/v1/scripts/example/runs','POST') === undefined,
  'Script contents, run output and execution requests bypass caching and offline replay.');
check(await request('/api/v1/files/content?root=outputs&path=sample.png') === undefined
  && await request('/api/v1/files/content?root=outputs&path=sample.png','HEAD') === undefined,
  'Private file previews and downloads bypass the interface cache.');
check(await request('/api/v1/models') === undefined && await request('/api/v1/models/living-room') === undefined,'Local model catalog and geometry bypass the interface cache.');
check(await request('/api/v1/files/content?root=outputs&path=reports%2Fsession-storage-comparison.json') === undefined,
  'The private session-storage report bypasses the interface cache.');
network='offline';
check((await(await request('/?version=2')).text()).includes('Interface /'),'A saved interface can reload offline despite a cache-busting page query.');
check((await(await request('/computer.js')).text()).includes('Interface /computer.js'),'The Computer interface can load offline.');
check((await(await request('/local-files.js')).text()).includes('Interface /local-files.js'),'The local-files detail interface is available in the saved shell.');
check((await(await request('/model-viewer.js')).text()).includes('Interface /model-viewer.js') && (await(await request('/vendor/three.module.js')).text()).includes('Interface /vendor/three.module.js'),'The shipped model renderer is available offline without caching private geometry.');
check((await(await request('/vendor/title-tip.js')).text()).includes('Interface /vendor/title-tip.js'),'Commit tooltips remain available in the saved interface.');
check((await(await request('/vendor/panel-tip.js')).text()).includes('Interface /vendor/panel-tip.js') && (await(await request('/phone-info.js')).text()).includes('Interface /phone-info.js'),'Touch metric disclosures and their shared dismissal behavior remain available offline.');
check((await(await request('/devices.js')).text()).includes('Interface /devices.js') && (await(await request('/views.js')).text()).includes('Interface /views.js'),'The Devices interface and shared view navigation can load offline.');
check((await(await request('/phone-usage.js')).text()).includes('Interface /phone-usage.js') && (await(await request('/phone-usage.css')).text()).includes('Interface /phone-usage.css') && (await(await request('/phone-ui.css')).text()).includes('Interface /phone-ui.css') && (await(await request('/vendor/swipe-deck.js')).text()).includes('Interface /vendor/swipe-deck.js'),'The unified Usage view, native presentation and shared swipe driver remain available offline.');
check((await(await request('/session-storage-model.js')).text()).includes('Interface /session-storage-model.js')
  && (await(await request('/session-storage.js')).text()).includes('Interface /session-storage.js'),
  'The storage comparison interface remains available offline without caching its private measurements.');
network=502;
check((await(await request('/')).text()).includes('Interface /'),'A temporary proxy/server failure preserves access to the saved interface.');
for (const status of [403,404]) {
  network=status;
  const response=await request('/');
  check(response.status === status && (await response.text()) === 'Server response','An HTTP '+status+' response never falls back to cached interface assets.');
}
network=200;
check((await(await request('/')).text()).includes('Interface /'),'Network delivery resumes when the server recovers.');
console.log(`${checks} offline interface and access-boundary checks passed.`);
