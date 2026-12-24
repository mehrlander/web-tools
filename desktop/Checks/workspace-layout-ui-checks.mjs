import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const at=new Date().toISOString(),key=n=>n.toString(16).padStart(24,'0');
const comparison=(branch='main',behind=0)=>({state:behind?'behind':'current',branch,ahead:0,behind});
const checkout=(id,path,branch='main',behind=0)=>({key:key(id),name:path,path,displayName:path.split('/').at(-1),branch,
  changed:0,untracked:0,conflicts:0,tracked:comparison(branch,behind),main:comparison(),branchStatus:{state:branch==='main'?'main':'review'}});
const alpha=checkout(1,'alpha/main','main',3),task=checkout(2,'alpha/worktrees/topic','codex/topic',7),archived=checkout(3,'alpha/archive/old','old');
const beta=checkout(4,'beta/main','main',9),legacy={...checkout(5,'legacy-main'),name:'legacy-main'};
delete legacy.path;delete legacy.displayName;
alpha.localFiles={key:alpha.key,name:alpha.name,state:'ready',observedAt:at,partial:false,notice:null,entries:[
  {key:key(14),path:'cache/',kind:'folder',gitState:'ignored',bytes:100,files:1,modifiedAt:at,partial:false,role:null}
]};
// The explicit path remains authoritative even when two saved checkout names are leaves.
beta.name='main';
task.changed=4;task.untracked=2;
task.localFiles={key:task.key,name:task.name,state:'ready',observedAt:at,partial:false,notice:null,entries:[
  {key:key(6),path:'src/cache/',kind:'folder',gitState:'ignored',bytes:1200,files:2,modifiedAt:at,partial:false,role:null},
  {key:key(7),path:'note.txt',kind:'file',gitState:'untracked',bytes:12,files:1,modifiedAt:at,partial:false,role:null}
]};
const repo=(id,name,checkouts)=>({key:key(id),name:'fixture/'+name,url:'https://github.com/fixture/'+name,checkedAt:at,notice:null,checkouts});
const alphaRepo=repo(10,'alpha',[alpha,task,archived]),betaRepo=repo(11,'beta',[beta]);
const snapshot={schemaVersion:1,machineName:'Fixture',observedAt:at,refreshing:[],repositories:[alphaRepo,betaRepo,repo(12,'legacy',[legacy])]};
const entry=(name,kind='folder',gitState=null)=>({name,kind,gitState,bytes:kind==='file'?12:null,modifiedAt:at,role:null});
const folders=new Map([
  ['',[entry('alpha'),entry('beta'),entry('legacy-main'),entry('notes.txt','file')]],
  ['alpha',[entry('main'),entry('worktrees'),entry('archive')]],
  ['alpha/main',[entry('README.md','file','tracked')]],
  ['alpha/worktrees',[entry('topic')]],
  ['alpha/worktrees/topic',[entry('src','folder','tracked'),entry('note.txt','file','untracked')]],
  ['alpha/worktrees/topic/src',[entry('cache','folder','ignored'),entry('readme.txt','file','tracked')]],
  ['alpha/worktrees/topic/src/cache',[entry('local.txt','file','ignored')]],
  ['alpha/archive',[entry('old')]],
  ['alpha/archive/old',[entry('README.md','file','tracked')]],
  ['beta',[entry('main')]],
  ['beta/main',[entry('README.md','file','tracked')]],
  ['legacy-main',[]]
]);
const dom=new JSDOM(read('../phone/index.html'),{url:'https://fixture.example.ts.net/#view=files&root=gh',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,doc=w.document,requests=[];let timer=0,checks=0,offline=false;
w.setTimeout=()=>++timer;w.clearTimeout=()=>{};w.scrollTo=()=>{};w.matchMedia=()=>({matches:false});
w.AbortController=AbortController;w.TextDecoder=TextDecoder;
w.fetch=async(raw,options={})=>{
  const url=new URL(raw,w.location);requests.push({url,...options});if(offline)throw new Error('Offline');
  if(url.pathname==='/api/v1/repositories')return {ok:true,status:200,headers:new Headers(),json:async()=>structuredClone(snapshot)};
  if(url.pathname==='/api/v1/files/content')return {ok:true,status:200,headers:new Headers({'Content-Type':'text/plain','Content-Length':'4'}),
    body:options.method==='HEAD'?null:new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('text'));controller.close();}})};
  assert.equal(url.pathname,'/api/v1/files');const path=url.searchParams.get('path');
  return {ok:true,status:200,json:async()=>({schemaVersion:1,rootName:'gh',path,state:'ready',observedAt:at,partial:false,notice:null,entries:structuredClone(folders.get(path)||[])})};
};
for(const path of ['../../lib/kits/title-tip.js','../phone/local-files.js','../phone/repositories.js','../../lib/kits/swipe-deck.js','../phone/views.js'])w.eval(read(path));
const flush=async()=>{for(let n=0;n<4;n++)await new Promise(resolve=>setImmediate(resolve));};
const check=(value,message)=>{assert.ok(value,message);checks++;};
const click=selector=>{const target=doc.querySelector(selector);assert.ok(target,selector);target.click();};
const route=async hash=>{w.history.replaceState(null,'',hash);w.dispatchEvent(new w.PopStateEvent('popstate'));await flush();};
const poll=async()=>{w.dispatchEvent(new w.Event('online'));await flush();};
const row=id=>doc.querySelector(`[data-checkout="${id}"]`);
const behind=id=>row(id)?.querySelector(`[data-commit="${id}:files:behind"]`);
await flush();
check(doc.querySelectorAll('[data-repository]').length===3&&doc.querySelector('#local-observed').textContent.endsWith('3 repos'),
  'Nested containers and legacy grouped folders each count once at the repository root.');
check(row(alpha.key)?.querySelector('[data-folder="alpha"]')&&row(beta.key)?.querySelector('[data-folder="beta"]')
  &&!doc.querySelector('#workfolders-other [data-folder="alpha"],#workfolders-other [data-folder="beta"]'),
  'Physical repository containers open themselves and remain visible outside Other files.');
check(behind(alpha.key)?.textContent==='3'&&behind(beta.key)?.textContent==='9'&&doc.querySelector('[data-folder="legacy-main"]')?.textContent.trim()==='legacy',
  'Unique main observations retain independent comparison counts while flat legacy grouping stays available.');
const helper=checkout(15,'_alpha-helper','main',2);
alphaRepo.checkouts.push(helper);folders.get('').push(entry(helper.path));folders.set(helper.path,[]);await poll();
check(row(alpha.key)?.querySelector('[data-folder="alpha"]')?.textContent.trim()==='alpha'
  &&row(helper.key)?.querySelector('[data-folder="_alpha-helper"]')?.textContent.trim()==='_alpha-helper'
  &&behind(alpha.key)?.textContent==='3'&&behind(helper.key)?.textContent==='2',
  'An independent copy uses its physical folder name beside a repository container, with separate comparison counts.');
click('[data-folder="_alpha-helper"]');await flush();
check(doc.querySelector('#local-breadcrumb').textContent==='gh/_alpha-helper'&&doc.querySelector('#folder-actions [data-menu]')?.dataset.menu===helper.key,
  'The independently labelled copy opens its own physical folder and checkout actions.');
await route('#view=files&root=gh');
alphaRepo.checkouts.pop();folders.get('').pop();folders.delete(helper.path);await poll();
click(`[data-checkout="${alpha.key}"] [data-metric="ignored"]`);click(`[data-inventory="${alpha.key}:ignored"]`);await flush();
check(new URLSearchParams(w.location.hash.slice(1)).get('folder')==='alpha/main'&&doc.querySelector('[data-folder="alpha/main/cache"]'),
  'A container-row status shortcut opens its main checkout path while the container folder button retains its physical parent path.');
await route('#view=files&root=gh');
alphaRepo.checkouts.push(checkout(13,'alpha/archive/main'));await poll();
check(doc.querySelector('[data-repository="'+alphaRepo.key+'"] [data-folder="alpha"]')&&!row(alpha.key)&&!doc.querySelector('[data-repository="'+alphaRepo.key+'"] [data-menu]'),
  'A container remains visible without choosing status or actions from ambiguous default-branch folders.');
alphaRepo.checkouts.pop();await poll();
click('[data-folder="alpha"]');await flush();
check(doc.querySelector('#local-breadcrumb').textContent==='gh/alpha'&&['main','worktrees','archive'].every(name=>doc.querySelector(`[data-folder="alpha/${name}"]`)),
  'Opening a container displays its physical main, worktrees and archive hierarchy.');
check(row(alpha.key)?.querySelector('[data-folder="alpha/main"]')?.textContent.trim()==='main'&&behind(alpha.key)?.textContent==='3'
  &&row(alpha.key)?.querySelector('[data-menu]')?.dataset.menu===alpha.key&&!doc.querySelector('#folder-actions [data-menu]')
  &&doc.querySelectorAll('#branch-'+alpha.key).length===1,
  'The nested main row owns its leaf label and checkout actions without duplicating checkout controls in the container header.');
click('[data-folder="alpha/worktrees"]');await flush();
check(row(task.key)?.querySelector('[data-folder="alpha/worktrees/topic"]')?.textContent.trim()==='topic'&&behind(task.key)?.textContent==='7'
  &&row(task.key)?.querySelector('[data-metric="changed"]')?.textContent==='4'&&row(task.key)?.querySelector('[data-metric="untracked"]')?.textContent==='2',
  'Nested task rows retain their own branch comparison and independent local status counts.');
click(`[data-branch-signal="${task.key}"]`);
check(doc.querySelector('#branch-'+task.key)?.textContent.includes('Branch needs review')&&doc.querySelector(`[data-branch-signal="${task.key}"]`)?.classList.contains('text-amber-700'),
  'A nested task keeps its review state separate from its comparison and local status counts.');
click('[data-folder="alpha/worktrees/topic"]');await flush();
check(doc.querySelector('#local-breadcrumb').textContent==='gh/alpha/worktrees/topic'&&doc.querySelector('#folder-actions [data-menu]')?.dataset.menu===task.key
  &&w.NowRepositories.context()?.repo==='fixture/alpha'&&w.NowRepositories.context()?.path==='',
  'Checkout association uses the complete nested path for breadcrumbs, actions and remote context.');
click('#folder-actions [data-metric="ignored"]');click(`[data-inventory="${task.key}:ignored"]`);await flush();
check(new URLSearchParams(w.location.hash.slice(1)).get('folder')===task.path&&doc.querySelector('[data-folder="alpha/worktrees/topic/src/cache"]'),
  'An inventory shortcut navigates to the checkout path and keeps nested ignored inventory paths.');
click('[data-folder="alpha/worktrees/topic/src/cache"]');await flush();
check(doc.querySelector('#local-breadcrumb').textContent==='gh/alpha/worktrees/topic/src/cache'&&w.NowRepositories.context()?.path===null
  &&doc.querySelector('#folder-actions [data-menu]')?.dataset.menu===task.key,
  'Longest checkout ancestry retains actions and excludes an ignored nested folder from a GitHub path.');
await route('#view=files&root=gh&folder=alpha%2Fworktrees%2Ftopic%2Fsrc&filter=ignored');
check(doc.querySelector('[data-folder="alpha/worktrees/topic/src/cache"]')?.textContent.includes('2 files')&&!doc.querySelector('[data-file="alpha/worktrees/topic/src/readme.txt"]'),
  'Inventory ancestry removes the complete checkout path before matching a nested folder prefix.');
await route('#view=files&root=gh&file=alpha%2Fworktrees%2Ftopic%2Fsrc%2Freadme.txt');
check(doc.querySelector('h2')?.textContent==='readme.txt'&&doc.querySelector('[data-folder="alpha/worktrees/topic/src"]')
  &&doc.querySelector('#file-preview')?.textContent==='text'&&w.NowRepositories.context()?.repo==='fixture/alpha',
  'A direct nested file route preserves its folder breadcrumbs, protected content path and checkout ancestry.');
click('#repository-back');await flush();
check(new URLSearchParams(w.location.hash.slice(1)).get('folder')==='alpha/worktrees/topic/src',
  'Parent navigation from a directly opened file returns to its complete nested folder.');
const longFile=['a'.repeat(180),'b'.repeat(180),'c'.repeat(180),'note.txt'].join('/');
await route('#'+new URLSearchParams({view:'files',root:'gh',file:longFile}));
check(longFile.length>512&&longFile.length<=1024&&longFile.split('/').length<=32&&doc.querySelector('h2')?.textContent==='note.txt'
  &&requests.some(request=>request.method==='HEAD'&&request.url.pathname==='/api/v1/files/content'&&request.url.searchParams.get('path')===longFile)
  &&doc.querySelector('[data-folder="'+longFile.split('/').slice(0,-1).join('/')+'"]')&&doc.querySelector('#file-preview')?.textContent==='text',
  'A direct file route longer than 512 characters preserves its complete content path and breadcrumbs within the server navigation limits.');
await route('#view=repositories&checkout='+beta.key);
check(doc.querySelector('#local-breadcrumb').textContent==='gh/beta/main'&&doc.querySelector('#folder-actions [data-menu]')?.dataset.menu===beta.key
  &&w.NowRepositories.context()?.repo==='fixture/beta',
  'Checkout-key links resolve the explicit path even when another repository has the same main leaf label.');
await route('#view=files&root=gh&folder=alpha%2Farchive');
check(row(archived.key)?.querySelector('[data-folder="alpha/archive/old"]')&&doc.querySelector('#local-breadcrumb').textContent==='gh/alpha/archive',
  'Archived checkouts remain browsable at their physical nested location.');
await route('#view=files&root=gh');
betaRepo.mainSync={state:'updated',reason:null,folder:beta.path,checkedAt:at,updatedAt:at};
alphaRepo.mainSync={state:'blocked',reason:'workspace-maintenance',folder:alpha.path,checkedAt:at,updatedAt:null};await poll();
click(`[data-branch-signal="${alpha.key}"]`);
check(doc.querySelector('#branch-'+alpha.key)?.textContent.includes('the workspace layout is being maintained')
  &&doc.querySelector(`[data-branch-signal="${alpha.key}"]`)?.classList.contains('text-stone-500'),
  'Workspace maintenance reports a protected hold with a neutral repository signal.');
click('[data-sync-strip]');
check(doc.querySelector('[data-sync-group="protected"] [data-folder="alpha/main"]')&&doc.querySelector('#repository-sync-panel')?.textContent.includes('after workspace maintenance finishes')
  &&!doc.querySelector('[data-sync-group="attention"]'),
  'The status details preserve the nested default-folder route and concise maintenance retry guidance.');
click('[data-sync-strip]');click(`[data-branch-signal="${beta.key}"]`);
check(doc.querySelector('#branch-'+beta.key)?.textContent.includes('Default folder beta/main was updated automatically.')
  &&!doc.querySelector('#branch-'+alpha.key)?.textContent.includes('beta/main'),
  'An automatic update attaches only to the matching full checkout path across duplicate main labels.');
alphaRepo.mainSync={...alphaRepo.mainSync,reason:'workspace-layout-unavailable'};await poll();click('[data-sync-strip]');
check(doc.querySelector('[data-sync-group="attention"] [data-folder="alpha/main"]')&&doc.querySelector('#repository-sync-panel')?.textContent.includes('Review the workspace layout')
  &&doc.querySelector(`[data-branch-signal="${alpha.key}"]`)?.classList.contains('text-amber-700'),
  'An unvalidated workspace layout remains a distinct attention result with review guidance.');
await route('#view=files&root=gh&folder=alpha%2Fmainly');
check(!doc.querySelector('#folder-actions [data-menu]')&&w.NowRepositories.context()===null,
  'Checkout ancestry requires a path segment boundary rather than a shared prefix.');
for(const path of ['../private','alpha/../private','alpha\\main','/alpha/main','alpha//main','alpha/.git/config',Array(33).fill('folder').join('/'),Array(5).fill('a'.repeat(205)).join('/')]){
  const before=requests.length;await route('#'+new URLSearchParams({view:'files',root:'gh',folder:path}));
  check(!requests.slice(before).some(request=>request.url.searchParams.get('path')===path)&&!doc.querySelector('#local-breadcrumb')?.textContent.includes('private'),
    'Unsafe nested folder routes never reach the files API: '+path);
}
const before=requests.length;await route('#view=files&root=gh&file=alpha%2F..%2Fsecret.txt');
check(!requests.slice(before).some(request=>request.url.pathname==='/api/v1/files/content'),
  'An unsafe direct file route cannot initiate a protected content read.');
await route('#view=files&root=gh');offline=true;await poll();
check(row(alpha.key)?.querySelector('[data-folder="alpha"]')&&row(beta.key)?.querySelector('[data-folder="beta"]')
  &&doc.querySelector('#connection').textContent==='Saved'&&doc.querySelector('[data-fetch="all"]')?.disabled,
  'Offline nested containers retain saved rows and comparison counts while manual checks remain disabled.');
const saved=new JSDOM(read('../phone/index.html'),{url:'https://saved.example.ts.net/#view=files&root=gh',runScripts:'outside-only',pretendToBeVisual:true});
try{
  const sw=saved.window;
  sw.localStorage.setItem('web-tools-repositories-snapshot',w.localStorage.getItem('web-tools-repositories-snapshot'));
  sw.localStorage.setItem('web-tools-files-root',w.localStorage.getItem('web-tools-files-root'));
  sw.setTimeout=()=>1;sw.clearTimeout=()=>{};sw.scrollTo=()=>{};sw.AbortController=AbortController;sw.matchMedia=()=>({matches:false});sw.fetch=async()=>{throw new Error('Offline');};
  for(const path of ['../../lib/kits/title-tip.js','../phone/local-files.js','../phone/repositories.js','../../lib/kits/swipe-deck.js','../phone/views.js'])sw.eval(read(path));
  await flush();
  check(sw.document.querySelector('[data-checkout="'+alpha.key+'"] [data-folder="alpha"]')&&sw.document.querySelector('[data-checkout="'+beta.key+'"] [data-folder="beta"]')
    &&sw.document.querySelector('#connection').textContent==='Saved',
    'An offline reload accepts new path metadata and restores physical container rows from saved observations.');
}finally{saved.window.close();}
check(requests.every(request=>!request.method||['GET','HEAD'].includes(request.method)),
  'Nested browsing, inventory shortcuts and status explanations issue no Git actions.');
console.log(`${checks} nested workspace path, hierarchy, status and navigation checks passed.`);
dom.window.close();
