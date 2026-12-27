import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const at=new Date().toISOString(),encoder=new TextEncoder();
const flush=async()=>{for(let n=0;n<4;n++)await new Promise(resolve=>setImmediate(resolve));};
const fileRoute=(path,root='outputs')=>'#'+new URLSearchParams({view:'files',root,file:path});
const selectedRoot=doc=>doc.querySelector('[data-file-root][aria-selected="true"]')?.dataset.fileRoot;
let checks=0;
const check=(condition,message)=>{assert.ok(condition,message);checks++;};

async function fixture(hash,{repositoryStatus=503,deck=false,entries=null,folderStatus=200,contentRoute='/api/v1/files/content'}={}){
  const dom=new JSDOM(read('../phone/index.html'),{url:'https://fixture.example.ts.net/?private=discard'+hash,runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window,doc=w.document,requests=[],created=[],revoked=[],copied=[],timers=new Map(),historyWrites=[],scriptReviews=[];
  const state={status:200,mime:'image/png',bytes:new Uint8Array([137,80,78,71]),length:null,hold:null,oversized:false,cancelled:0,entries,folderStatus,files:new Map()};
  let timerId=0;
  w.setTimeout=(fn,delay)=>{timers.set(++timerId,{fn,delay});return timerId;};w.clearTimeout=id=>timers.delete(id);
  w.scrollTo=()=>{};w.AbortController=AbortController;w.TextDecoder=TextDecoder;w.Blob=Blob;
  w.matchMedia=()=>({matches:false});
  if(deck){
    w.requestAnimationFrame=fn=>w.setTimeout(()=>fn(w.performance.now()),0);w.cancelAnimationFrame=id=>w.clearTimeout(id);
    w.HTMLElement.prototype.scrollTo=function(value,y){
      if(typeof value==='object'){if(value.left!==undefined)this.scrollLeft=value.left;if(value.top!==undefined)this.scrollTop=value.top;}
      else{this.scrollLeft=value;this.scrollTop=y||0;}
      this.dispatchEvent(new w.Event('scroll'));
    };
  }
  w.NowScripts={setActive(){},connection(){},openFromFile:(root,path,name)=>scriptReviews.push({root,path,name})};
  for(const method of ['pushState','replaceState']){const original=w.history[method].bind(w.history);w.history[method]=(...args)=>{historyWrites.push({method,url:args[2],state:args[0]});return original(...args);};}
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async value=>copied.push(value)}});
  w.URL.createObjectURL=blob=>{const url='blob:https://fixture.example.ts.net/'+created.length;created.push({url,blob});return url;};
  w.URL.revokeObjectURL=url=>revoked.push(url);
  const entry=(name,kind='file')=>({name,kind,gitState:null,bytes:kind==='file'?4:null,modifiedAt:at,role:null});
  w.fetch=async(raw,options={})=>{
    const url=new URL(raw,w.location),method=options.method||'GET';requests.push({url,method,...options});
    if(url.pathname==='/api/v1/repositories')return {ok:repositoryStatus===200,status:repositoryStatus,headers:new Headers(),json:async()=>({schemaVersion:1,machineName:'Lenovo',observedAt:at,refreshing:[],repositories:[]})};
    if(url.pathname==='/api/v1/files'){
      const path=url.searchParams.get('path'),root=url.searchParams.get('root')||'gh';
      const entries=path==='run'&&state.entries?state.entries.map(value=>typeof value==='string'?entry(value):({...entry(value.name,value.kind||'file'),...value})):root==='downloads'?(path?[entry('photo.png')]:[entry('Photos','folder'),entry('existing.png')]):path==='run'?[entry('validation.png'),entry('<img onerror=x>.txt')]:[entry(root==='outputs'?'run':'project','folder')];
      return {ok:state.folderStatus===200,status:state.folderStatus,headers:new Headers(),json:async()=>({schemaVersion:1,path,rootName:root==='downloads'?'Downloads':root==='outputs'?'Assistant outputs':'gh',state:'ready',observedAt:at,partial:false,notice:null,entries})};
    }
    assert.equal(url.pathname,contentRoute);
    const source=state.files.get(url.searchParams.get('path'))||state;
    const status=source.status??state.status,mime=source.mime??state.mime,bytes=source.bytes??state.bytes,oversized=source.oversized??state.oversized;
    const hold=source.hold??state.hold;if(method==='GET'&&hold)await hold;
    const body=method==='HEAD'?null:new ReadableStream({
      start(controller){controller.enqueue(bytes);if(!oversized)controller.close();},
      cancel(){state.cancelled++;},
    });
    return {ok:status===200,status,headers:new Headers({'Content-Type':mime,'Content-Length':String(source.length??state.length??bytes.byteLength)}),body};
  };
  for(const path of ['../../node_modules/marked/lib/marked.umd.js','../../node_modules/dompurify/dist/purify.min.js','../phone/reading.js','../../lib/kits/title-tip.js'])w.eval(read(path));
  if(deck){w.eval(read('../../lib/kits/swipe-deck.js'));w.eval(read('../phone/file-preview.js'));}
  for(const path of ['../phone/local-files.js','../phone/repositories.js'])w.eval(read(path));
  if(!deck)w.eval(read('../../lib/kits/swipe-deck.js'));w.eval(read('../phone/views.js'));
  await flush();
  const click=selector=>{assert.ok(doc.querySelector(selector),selector);doc.querySelector(selector).click();};
  const settle=async()=>{for(let n=0;n<5;n++){for(const [id,timer] of [...timers])if(!timer.delay){timers.delete(id);timer.fn();}await flush();}};
  const route=async hash=>{w.history.replaceState(null,'',hash);w.dispatchEvent(new w.PopStateEvent('popstate'));await settle();};
  const poll=async()=>{w.dispatchEvent(new w.Event('online'));await flush();};
  const travel=async direction=>{w.history[direction]();await settle();};
  return {dom,w,doc,state,requests,created,revoked,copied,historyWrites,scriptReviews,click,settle,route,travel,poll,close:()=>w.close()};
}

const first=await fixture(fileRoute('run/validation.png'));
try{
  const {w,doc,requests,created,revoked,copied,click,settle,state,poll}=first;
  check(doc.querySelector('#file-preview img')?.src===created[0].url,'A fresh outputs deep link previews the image without repository metadata.');
  check(requests.some(r=>r.method==='HEAD'&&r.url.searchParams.get('root')==='outputs')&&requests.some(r=>r.method==='GET'&&r.url.pathname.endsWith('/content')),'The preview checks protected metadata and fetches its actual bytes.');
  check(new URL(doc.querySelector('#file-download').href).searchParams.get('download')==='1','Download requests an attachment through the protected content API.');
  check(selectedRoot(doc)==='outputs'&&!doc.querySelector('#repository-back').hidden,'The selected location tab and Back reflect a direct file link.');
  const tabs=[...doc.querySelectorAll('[data-file-root]')],panel=doc.getElementById('file-location-panel');
  check(tabs.map(tab=>tab.dataset.fileRoot).join(',')==='downloads,gh,outputs'&&tabs.every(tab=>tab.getAttribute('role')==='tab'&&tab.getAttribute('aria-controls')==='file-location-panel')
    &&tabs.filter(tab=>tab.tabIndex===0).length===1&&doc.querySelector('[role=tablist]')?.getAttribute('aria-label')==='File locations'
    &&panel?.getAttribute('role')==='tabpanel'&&panel.getAttribute('aria-labelledby')===tabs.find(tab=>tab.getAttribute('aria-selected')==='true').id,
    'File previews retain three sibling location tabs and one labelled content panel with a single keyboard entry point.');
  click('[data-file-copy]');await flush();
  const copiedUrl=new URL(copied[0]),params=new URLSearchParams(copiedUrl.hash.slice(1));
  check(copiedUrl.search===''&&!copiedUrl.username&&!copiedUrl.password&&[...params.keys()].join(',')==='view,root,file'&&params.get('file')==='run/validation.png','Copy link retains only the view, named root and relative file, without incidental query data.');
  check(doc.querySelector('#file-status').textContent==='Link copied','Copy has an accessible completion status.');
  check(Object.keys(w.localStorage).every(key=>!w.localStorage.getItem(key).includes('data:image'))&&!w.localStorage.getItem('web-tools-files-snapshot'),'File bodies and preview URLs do not enter persistent browser storage.');
  const old=created[0].url;click('#repository-back');await settle();
  check(new URLSearchParams(w.location.hash.slice(1)).get('folder')==='run'&&new URLSearchParams(w.location.hash.slice(1)).get('root')==='outputs'&&doc.querySelector('[data-file="run/validation.png"]'),'Back from a fresh file link opens its parent in the same named root.');
  check(revoked.includes(old)&&!doc.querySelector('#file-preview'),'Leaving a file revokes its image URL and removes its content.');
  w.NowViews.scrollTo(135,'files');click('[data-file="run/validation.png"]');await settle();
  doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await settle();
  check(w.NowViews.scrollPosition('files')===135&&new URLSearchParams(w.location.hash.slice(1)).get('folder')==='run','Escape restores the folder and its reading position.');
  click('[data-file-root="gh"]');await settle();
  check(new URLSearchParams(w.location.hash.slice(1)).get('root')==='gh'&&doc.querySelector('[data-folder="project"]'),'Selecting repository folders carries their explicit root and can list without repository status metadata.');
  click('[data-file-root="outputs"]');await settle();
  check(new URLSearchParams(w.location.hash.slice(1)).get('folder')==='run'&&w.NowViews.scrollPosition('files')===135,'Returning to a location restores its last folder and reading position.');
  click('[data-file="run/validation.png"]');await settle();
  state.status=403;await poll();
  check(!doc.querySelector('#file-preview img')&&doc.querySelector('#file-actions').hidden&&doc.querySelector('#file-status').textContent==='Access unavailable'&&revoked.length===created.length,'An access denial clears the previous preview, revokes its URL and hides content actions.');
  state.status=200;click('[data-file-root="gh"]');await settle();click('[data-file-root="outputs"]');await settle();
  check(!new URLSearchParams(w.location.hash.slice(1)).has('file')&&!new URLSearchParams(w.location.hash.slice(1)).has('folder')&&doc.querySelector('[data-folder="run"]'),
    'A denied private file is not restored from location memory after switching away and back.');
  check(requests.filter(r=>r.url.pathname.endsWith('/content')).every(r=>r.cache==='no-store'&&['GET','HEAD'].includes(r.method)),'Content reads bypass HTTP cache and issue no writes.');
}finally{first.close();}

const text=await fixture('#view=files&root=outputs&folder=run');
try{
  text.state.mime='text/plain; charset=utf-8';text.state.bytes=encoder.encode('<script>unsafe()</script> & private text');
  text.click('[data-file="run/<img onerror=x>.txt"]');await text.settle();
  check(text.doc.querySelector('h2').textContent==='<img onerror=x>.txt'&&!text.doc.querySelector('#repositories [onerror]'),'Untrusted filenames remain text in the reader header.');
  check(text.doc.querySelector('#file-preview pre')?.textContent==='<script>unsafe()</script> & private text'&&!text.doc.querySelector('#file-preview script'),'Plain text is decoded into textContent rather than interpreted as markup.');
  check(Object.keys(text.w.localStorage).every(key=>!text.w.localStorage.getItem(key).includes('private text')),'Text preview contents stay out of persistent storage.');
  text.state.length=1;text.state.bytes=new Uint8Array(1024*1024+1);text.state.oversized=true;await text.poll();
  check(!text.doc.querySelector('#file-preview pre')&&!text.doc.querySelector('#file-actions').hidden&&text.state.cancelled===1,'A file that grows beyond the preview cap cancels its body stream and retains Download.');
  text.state.status=404;await text.poll();
  check(text.doc.querySelector('#file-status').textContent==='File not found'&&text.doc.querySelector('#file-actions').hidden,'A missing file cannot leave stale content or download controls visible.');
}finally{text.close();}

const powershell=await fixture('#view=files&root=outputs&folder=run');
try{
  const {doc,state,route,poll,click,scriptReviews,requests}=powershell;
  state.mime='text/plain; charset=utf-8';state.bytes=encoder.encode('Get-Date');
  await route(fileRoute('run/check.PS1'));
  check(!doc.querySelector('#file-review-script').hidden&&doc.querySelector('#file-preview pre')?.textContent==='Get-Date',
    'A readable PowerShell file exposes Review and run beside the literal source preview.');
  check(scriptReviews.length===0&&requests.every(request=>['GET','HEAD'].includes(request.method)),
    'Opening a PowerShell file neither invokes the script editor nor sends an execution request.');
  click('[data-file-review-script]');
  check(scriptReviews.length===1&&scriptReviews[0].root==='outputs'&&scriptReviews[0].path==='run/check.PS1'&&scriptReviews[0].name==='check.PS1',
    'Review and run hands the named root, relative path and filename to the in-app Scripts editor.');
  check(requests.every(request=>['GET','HEAD'].includes(request.method)),
    'The review handoff issues no mutation or execution from the Files view.');
  state.bytes=new Uint8Array([255,254,...Buffer.from('Write-Output "Ω"','utf16le')]);await poll();
  check(doc.querySelector('#file-preview pre')?.textContent==='Write-Output "Ω"'&&!doc.querySelector('#file-review-script').hidden,
    'A Windows PowerShell UTF-16 file with a byte-order mark previews the correct source and retains Review and run.');
  const reviewed=scriptReviews.length;click('[data-file-review-script]');
  check(scriptReviews.length===reviewed+1&&scriptReviews.at(-1).path==='run/check.PS1'&&requests.every(request=>['GET','HEAD'].includes(request.method)),
    'Reviewing a UTF-16 PowerShell file opens its same protected file path without executing it.');
  state.bytes=encoder.encode('x'.repeat(65537));await poll();
  check(doc.querySelector('#file-review-script').hidden,'PowerShell files over the script limit retain their preview without a runnable handoff.');
  const count=scriptReviews.length;click('[data-file-review-script]');
  check(scriptReviews.length===count,'A hidden oversized script handoff cannot invoke the Scripts module.');
  state.bytes=encoder.encode('Get-Date');await route(fileRoute('run/readme.txt'));
  check(doc.querySelector('#file-review-script').hidden,'A non-PowerShell text file has no run action.');
  state.mime='application/octet-stream';await route(fileRoute('run/binary.ps1'));
  check(doc.querySelector('#file-review-script').hidden,'A PowerShell extension with unreadable binary content does not get a run action.');
}finally{powershell.close();}

const markdown=await fixture('#view=files&root=outputs&folder=run');
try{
  const {doc,w,state,route,poll}=markdown;
  state.mime='text/plain; charset=utf-8';
  state.bytes=encoder.encode('# Readable document\n\nA **private draft** with `code`.\n\n- First item\n- Second item\n\n| Column | Value |\n| --- | --- |\n| Example | 12 |\n\n```js\nconst value = 1;\n```\n\n[Safe](https://example.test/review) [Unsafe](javascript:alert(1)) [Credentials](https://user:secret@example.test/) [Relative](../other.md)\n\n![Image description](https://example.test/private-image.png)\n\n<script>unsafe()</script>');
  await route(fileRoute('run/review.MD'));
  const article=doc.querySelector('#file-preview article');
  check(article?.querySelector('h1')?.textContent==='Readable document'&&article.querySelector('strong')?.textContent==='private draft'&&article.querySelectorAll('li').length===2,'Markdown files render headings, emphasis and lists with document typography, including uppercase extensions.');
  check(article.querySelector('table td')?.textContent==='Example'&&article.querySelector('pre code')?.textContent==='const value = 1;\n'&&article.classList.contains('px-4'),'Markdown tables and fenced code retain the shared reader styles and phone padding.');
  const links=[...article.querySelectorAll('a')];
  check(links.length===1&&links[0].href==='https://example.test/review'&&links[0].target==='_blank'&&links[0].rel==='noopener noreferrer'
    &&!article.querySelector('script,img,[onerror]')&&article.textContent.includes('<script>unsafe()</script>'),'Markdown renders through the existing sanitizer without active markup, fetched images, unsafe URLs or credential links.');
  const source=doc.querySelector('#file-open'),sourceUrl=new URL(source.href);
  check(source.textContent==='Open source ↗'&&sourceUrl.pathname==='/api/v1/files/content'&&sourceUrl.searchParams.get('path')==='run/review.MD'&&sourceUrl.searchParams.get('root')==='outputs'
    &&new URL(doc.querySelector('#file-download').href).searchParams.get('download')==='1','The rendered document retains protected raw-source and download actions.');
  check(Object.keys(w.localStorage).every(key=>!w.localStorage.getItem(key).includes('private draft')),'Rendered Markdown stays out of persistent storage.');
  const long='# Full document\n\n'+'A paragraph of document content.\n\n'.repeat(900)+'## Final section\n\nEnd of the complete file.';
  state.bytes=encoder.encode(long);await poll();
  check(doc.querySelector('#file-preview article h2')?.textContent==='Final section'&&doc.querySelector('#file-preview article').textContent.includes('End of the complete file.')
    &&!w.NowReading.markdown(long).includes('Final section'),'File rendering includes content beyond the activity excerpt limit while activity excerpts keep their existing bound.');
  state.bytes=encoder.encode('<task-notification>\n<summary>A task summary</summary>\n<details>Keep these document details.</details>\n</task-notification>');
  await route(fileRoute('run/notification.md'));
  check(doc.querySelector('#file-preview article').textContent.includes('Keep these document details.')&&!doc.querySelector('#file-preview [data-notification]'),'A Markdown document is not rewritten into an activity notification summary.');
  delete w.NowReading;await poll();
  check(doc.querySelector('#file-preview pre')?.textContent.includes('<task-notification>')&&doc.querySelector('#file-open').textContent==='Open ↗','If the reader is unavailable, Markdown remains readable as literal text.');
}finally{markdown.close();}

const binary=await fixture('#view=files&root=outputs&folder=run');
try{
  binary.state.mime='text/html';binary.state.bytes=encoder.encode('<script>unsafe()</script>');
  binary.click('[data-file="run/validation.png"]');await binary.settle();
  check(!binary.doc.querySelector('#file-actions').hidden&&!binary.doc.querySelector('#file-preview').childElementCount&&binary.requests.filter(r=>r.url.pathname.endsWith('/content')).every(r=>r.method==='HEAD'),'Active and unsupported formats get download actions without reading or rendering their bodies.');
}finally{binary.close();}

const race=await fixture('#view=files&root=outputs&folder=run');
try{
  let release;race.state.hold=new Promise(resolve=>release=resolve);
  race.click('[data-file="run/validation.png"]');await flush();
  race.click('[data-file-root="downloads"]');await race.settle();
  release();await race.settle();
  check(selectedRoot(race.doc)==='downloads'&&!race.doc.querySelector('#file-preview')&&race.created.length===0&&race.requests.some(r=>r.method==='GET'&&r.signal.aborted),'A late body response cannot leak its preview into another location tab.');
}finally{race.close();}

const downloads=await fixture('#view=files');
try{
  const {w,doc,requests,click,settle,copied}=downloads;
  check(selectedRoot(doc)==='downloads'&&doc.querySelector('[data-file-root="downloads"]').textContent.trim()==='Downloads'&&doc.querySelector('[data-file="existing.png"]'),'The Files entry opens existing Downloads files without repository metadata or publishing.');
  check(requests.some(r=>r.url.pathname==='/api/v1/files'&&r.url.searchParams.get('root')==='downloads'),'The Downloads listing uses its fixed named root.');
  w.NowViews.scrollTo(88,'files');click('[data-file="existing.png"]');await settle();
  check(new URLSearchParams(w.location.hash.slice(1)).get('root')==='downloads'&&doc.querySelector('#file-preview img'),'Opening an existing Downloads file retains the root and existing preview behavior.');
  click('[data-file-copy]');await flush();
  const copiedRoute=new URLSearchParams(new URL(copied[0]).hash.slice(1));
  check(copiedRoute.get('root')==='downloads'&&copiedRoute.get('file')==='existing.png','Copied Downloads links name the existing file directly.');
  click('#repository-back');await settle();
  check(selectedRoot(doc)==='downloads'&&w.NowViews.scrollPosition('files')===88,'Back restores the Downloads list and reading position.');
  click('[data-folder="Photos"]');await settle();click('[data-file="Photos/photo.png"]');await settle();
  click('[data-file-copy]');await flush();
  const fresh=await fixture(new URL(copied.at(-1)).hash);
  try{
    check(selectedRoot(fresh.doc)==='downloads'&&fresh.doc.querySelector('#file-preview img'),'A copied Downloads file link opens directly in a fresh context.');
    fresh.click('#repository-back');await fresh.settle();
    const parent=new URLSearchParams(fresh.w.location.hash.slice(1));
    check(parent.get('root')==='downloads'&&parent.get('folder')==='Photos'&&fresh.doc.querySelector('[data-file="Photos/photo.png"]'),'Back from a direct Downloads file opens its actual parent in Downloads.');
  }finally{fresh.close();}
  check(requests.every(r=>r.method==='GET'||r.method==='HEAD'),'Browsing existing Downloads files issues only reads.');
}finally{downloads.close();}

const locations=await fixture('#view=files');
try{
  const {w,doc,click,settle,route,travel,requests,historyWrites}=locations;
  Object.defineProperty(w,'innerWidth',{configurable:true,value:320});
  check([...doc.querySelectorAll('[data-file-root]')].map(tab=>tab.textContent.trim()).join('|')==='Downloads|Repositories|Outputs'
    &&doc.querySelector('[data-file-root="outputs"]').getAttribute('aria-label')==='Assistant outputs',
    'The three concise location labels retain the full Assistant outputs accessible name at a narrow viewport.');
  const initialHash=w.location.hash,initialCalls=requests.length;
  doc.querySelector('[data-file-root="downloads"]').focus();
  doc.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  check(doc.activeElement.dataset.fileRoot==='gh'&&selectedRoot(doc)==='downloads'&&w.location.hash===initialHash&&requests.length===initialCalls,
    'Arrow navigation moves tab focus without selecting a new location or issuing a file request.');
  doc.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true}));
  check(doc.activeElement.dataset.fileRoot==='outputs'&&selectedRoot(doc)==='downloads','End focuses the last location without activating it.');
  doc.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Home',bubbles:true}));
  check(doc.activeElement.dataset.fileRoot==='downloads','Home focuses the first location.');
  doc.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
  check(doc.activeElement.dataset.fileRoot==='outputs','Left Arrow wraps keyboard focus to the last location.');
  doc.activeElement.click();await settle();
  check(selectedRoot(doc)==='outputs'&&doc.activeElement.dataset.fileRoot==='outputs','Activating a keyboard-focused location preserves focus after the content shell changes.');
  const writes=historyWrites.length,calls=requests.length,hash=w.location.hash;
  click('[data-file-root="outputs"]');await settle();
  check(historyWrites.length===writes&&requests.length===calls&&w.location.hash===hash,'Selecting the active location does not reset its route, refresh, or duplicate browser history.');
  click('[data-file-root="downloads"]');await settle();click('[data-folder="Photos"]');await settle();
  w.NowViews.scrollTo(66,'files');click('[data-file="Photos/photo.png"]');await settle();w.NowViews.scrollTo(42,'files');
  click('[data-file-root="outputs"]');await settle();click('[data-folder="run"]');await settle();click('[data-file="run/validation.png"]');await settle();w.NowViews.scrollTo(92,'files');
  click('[data-file-root="downloads"]');await settle();
  check(selectedRoot(doc)==='downloads'&&new URLSearchParams(w.location.hash.slice(1)).get('file')==='Photos/photo.png'
    &&doc.querySelector('#file-preview img')&&w.NowViews.scrollPosition('files')===42,
    'Returning to a location restores its exact open file and reading position.');
  const returnedImage=doc.querySelector('#file-preview img');
  w.NowViews.scrollTo(0,'files');returnedImage.dispatchEvent(new w.Event('load'));
  const restoredAfterLayout=w.NowViews.scrollPosition('files')===42;
  w.NowViews.scrollTo(57,'files');returnedImage.dispatchEvent(new w.Event('load'));
  check(restoredAfterLayout&&w.NowViews.scrollPosition('files')===57,
    'An image load restores a saved position after placeholder clamping, and a repeated load never rewinds subsequent reading.');
  await travel('back');
  check(selectedRoot(doc)==='outputs'&&new URLSearchParams(w.location.hash.slice(1)).get('file')==='run/validation.png'&&w.NowViews.scrollPosition('files')===92,
    'Browser Back retraces a location switch and restores the prior file.');
  await travel('forward');
  check(selectedRoot(doc)==='downloads'&&new URLSearchParams(w.location.hash.slice(1)).get('file')==='Photos/photo.png','Browser Forward restores the next location and file.');
  await route(fileRoute('existing.png','downloads'));
  check(new URLSearchParams(w.location.hash.slice(1)).get('file')==='existing.png'&&doc.querySelector('#file-preview img'),
    'An explicit file deep link takes precedence over the location’s remembered file.');
  click('[data-file-root="gh"]');await settle();click('[data-folder="project"]');await settle();w.NowViews.scrollTo(118,'files');
  click('[data-file-root="outputs"]');await settle();click('[data-file-root="gh"]');await settle();
  check(new URLSearchParams(w.location.hash.slice(1)).get('folder')==='project'&&w.NowViews.scrollPosition('files')===118,
    'A location also remembers a folder and its reading position.');
  click('#repository-back');await settle();
  const parent=new URLSearchParams(w.location.hash.slice(1));
  check(parent.get('root')==='gh'&&!parent.has('file')&&!parent.has('folder')&&selectedRoot(doc)==='gh',
    'In-app parent Back stays in the selected root after restoring a folder from another location.');
  await travel('back');
  check(selectedRoot(doc)==='outputs'&&new URLSearchParams(w.location.hash.slice(1)).get('file')==='run/validation.png',
    'Browser Back remains distinct from parent navigation and can return to the preceding location.');
  await route('#view=files&root=outputs&folder=run');
  check(!new URLSearchParams(w.location.hash.slice(1)).has('file')&&doc.querySelector('[data-file="run/validation.png"]'),
    'An explicit folder route is not replaced by a remembered file preview.');
  click('[data-folder=""]');await settle();
  check(selectedRoot(doc)==='outputs'&&!new URLSearchParams(w.location.hash.slice(1)).has('folder')&&doc.querySelector('[data-folder="run"]'),
    'The root breadcrumb returns only to the top of its selected sibling location.');
}finally{locations.close();}

for(const hash of ['#view=files&folder=project','#view=files&checkout=legacy','#view=repositories']){
  const legacy=await fixture(hash);
  try{check(selectedRoot(legacy.doc)==='gh','Legacy repository and rootless folder/checkout routes retain the gh root.');}
  finally{legacy.close();}
}
const legacyFile=await fixture('#view=files&file=project%2FREADME.md');
try{
  check(selectedRoot(legacyFile.doc)==='gh'&&legacyFile.requests.some(r=>r.method==='HEAD'&&r.url.searchParams.get('root')==='gh'),'A previously copied rootless file link retains the repository root.');
  legacyFile.click('[data-file-copy]');await flush();
  check(new URLSearchParams(new URL(legacyFile.copied[0]).hash.slice(1)).get('root')==='gh','New copies of legacy repository file links make the root explicit.');
}finally{legacyFile.close();}

const hostileRoot='outputs" data-injected="yes';
const hostile=await fixture(fileRoute('validation.png',hostileRoot));
try{
  const panel=hostile.doc.getElementById('file-location-panel');
  check(panel?.getAttribute('aria-labelledby')==='file-location-'+hostileRoot&&!hostile.doc.querySelector('[data-injected]'),
    'A root from a copied URL remains an escaped label reference rather than introducing markup.');
}finally{hostile.close();}

const mixed=await fixture('#view=files&root=outputs&folder=run',{deck:true,entries:[
  {name:'nested',kind:'folder'},'zeta.png','alpha.md','notes.bin','omega.jpg','last.txt',
]});
try{
  const {w,doc,state,requests,historyWrites,click,settle,created,revoked}=mixed;
  state.files.set('run/alpha.md',{mime:'text/plain',bytes:encoder.encode('# Selected document\n\nReadable body.')});
  state.files.set('run/notes.bin',{mime:'application/octet-stream',bytes:new Uint8Array([0,1,2])});
  w.NowViews.scrollTo(135,'files');
  const length=w.history.length,pushes=historyWrites.filter(row=>row.method==='pushState').length,folder=w.location.hash;
  click('[data-file="run/alpha.md"]');await settle();
  const host=doc.querySelector('[data-file-deck]');
  check(host?.parentElement===doc.body&&doc.querySelector('#overview').inert===true,'The folder reader mounts outside the app view strip and makes the covered background inert.');
  check(host.querySelector('#file-preview-title').textContent==='alpha.md'&&host.querySelector('[data-preview-position]').textContent==='2 of 5'
    &&host.querySelector('article h1')?.textContent==='Selected document','A middle file opens at its folder position, excludes directories, and uses its Markdown renderer.');
  check(requests.filter(row=>row.url.pathname.endsWith('/content')&&row.method==='HEAD').length===3,'Opening a middle file reads only the current file and its two neighbors.');
  check(w.history.length===length+1,'Opening the file reader adds one route entry without a second overlay entry.');
  const modifiedArrow=new w.KeyboardEvent('keydown',{key:'ArrowLeft',altKey:true,bubbles:true,cancelable:true});
  doc.activeElement.dispatchEvent(modifiedArrow);await settle();
  check(!modifiedArrow.defaultPrevented&&host.querySelector('#file-preview-title').textContent==='alpha.md','Alt+Left remains a browser navigation shortcut rather than moving the file reader.');
  const firstControl=host.querySelector('[data-preview-close]'),copyControl=host.querySelector('[data-preview-copy]'),lastControl=host.querySelector('.sd-slide[aria-hidden="false"]');
  check(lastControl.tabIndex===0&&[...host.querySelectorAll('.sd-slide')].every(slide=>slide===lastControl||slide.tabIndex===-1),
    'The selected reading surface is a keyboard stop and neighboring file surfaces are excluded.');
  copyControl.focus();const intoReading=new w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});copyControl.dispatchEvent(intoReading);
  check(!intoReading.defaultPrevented,'Tab can leave the header controls for the selected reading surface.');
  lastControl.focus();const pageDown=new w.KeyboardEvent('keydown',{key:'PageDown',bubbles:true,cancelable:true});lastControl.dispatchEvent(pageDown);
  check(!pageDown.defaultPrevented&&host.querySelector('#file-preview-title').textContent==='alpha.md','PageDown remains native on the focused reading surface without changing files.');
  lastControl.focus();const tab=new w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});lastControl.dispatchEvent(tab);
  const forwardWrapped=tab.defaultPrevented&&doc.activeElement===firstControl;
  const shiftTab=new w.KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true});firstControl.dispatchEvent(shiftTab);
  check(forwardWrapped&&shiftTab.defaultPrevented&&doc.activeElement===lastControl,'Tab and Shift+Tab include the reading surface and wrap without entering the inert background.');
  lastControl.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));await settle();
  check(doc.activeElement===host.querySelector('.sd-slide[aria-hidden="false"]')&&lastControl.tabIndex===-1,
    'Keyboard paging carries reading focus to the new file and removes the previous surface from tab order.');
  check(host===doc.querySelector('[data-file-deck]')&&host.querySelector('#file-preview-title').textContent==='notes.bin'
    &&host.querySelector('[data-preview-position]').textContent==='3 of 5','Next reuses the same reader and preserves the folder-provided file order.');
  check(host.textContent.includes('Preview unavailable for this file.')&&!host.querySelector('[data-preview-actions]').hidden
    &&!requests.some(row=>row.url.searchParams.get('path')==='run/notes.bin'&&row.method==='GET'),'An unsupported file stays in the sequence as a download card without fetching its body.');
  check(w.history.length===length+1&&historyWrites.filter(row=>row.method==='pushState').length===pushes+1
    &&w.history.state.filesBack===folder&&new URLSearchParams(w.location.hash.slice(1)).get('file')==='run/notes.bin','Swiping replaces the selected-file route while retaining its original folder return state.');
  click('[data-preview-previous]');await settle();click('[data-preview-previous]');await settle();
  check(host.querySelector('#file-preview-title').textContent==='zeta.png'&&host.querySelector('[data-preview-previous]').disabled,'The first folder file disables Previous instead of wrapping or entering its subfolder.');
  const imagePane=host.querySelector('.sd-slide[aria-hidden="false"] [data-preview-image]');
  check(imagePane.tabIndex===0,'The image viewport is reachable from the keyboard for native zoomed-image scrolling.');
  Object.defineProperties(imagePane,{clientWidth:{value:100},scrollWidth:{value:400}});
  imagePane.focus();const imageArrow=new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true});imagePane.dispatchEvent(imageArrow);await settle();
  check(!imageArrow.defaultPrevented&&host.querySelector('#file-preview-title').textContent==='zeta.png',
    'An overflowing image viewport keeps horizontal keys for native scrolling rather than changing files.');
  for(let i=0;i<4;i++){click('[data-preview-next]');await settle();}
  check(host.querySelector('#file-preview-title').textContent==='last.txt'&&host.querySelector('[data-preview-next]').disabled
    &&w.NowViews.current()==='files','The last file disables Next and file navigation never changes the app view.');
  click('[data-preview-copy]');await settle();
  const copied=new URL(mixed.copied.at(-1));
  check(copied.search===''&&new URLSearchParams(copied.hash.slice(1)).get('file')==='run/last.txt','Copy link follows the currently selected file without incidental browser query data.');
  doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await settle();
  check(!doc.querySelector('[data-file-deck]')&&w.location.hash===folder&&w.NowViews.scrollPosition('files')===135
    &&doc.activeElement?.dataset.file==='run/last.txt','Escape closes once and returns to the original folder position with the last selected file focused.');
  check(created.length===revoked.length&&!doc.querySelector('#overview').inert,'Closing the reader releases every image URL and restores background interaction.');
  await mixed.travel('forward');
  check(doc.querySelector('[data-file-deck] #file-preview-title')?.textContent==='last.txt','Forward reopens the last selected file recorded in the one preview entry.');
}finally{mixed.close();}

const horizontal=await fixture('#view=files&root=outputs&folder=run',{deck:true,entries:['wide.md','next.txt']});
try{
  const {w,doc,state,click,settle}=horizontal;
  state.files.set('run/wide.md',{mime:'text/plain',bytes:encoder.encode('# Wide content\n\n```text\na long code row\n```\n\n| Column | Value |\n| --- | --- |\n| Example | A long table cell |\n')});
  const outside=doc.createElement('pre');doc.body.append(outside);
  click('[data-file="run/wide.md"]');await settle();
  const host=doc.querySelector('[data-file-deck]'),code=host.querySelector('pre'),table=host.querySelector('table').parentElement;
  check([code,table].every(node=>node.style.overscrollBehaviorX==='contain'&&node.tabIndex===0)&&outside.style.overscrollBehaviorX==='',
    'Code and table horizontal scrollers are keyboard stops contained within the file preview only.');
  for(const scroller of [code,table]){
    Object.defineProperties(scroller,{clientWidth:{value:100},scrollWidth:{value:400}});
    scroller.focus();const arrow=new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true});scroller.dispatchEvent(arrow);await settle();
    check(!arrow.defaultPrevented&&host.querySelector('#file-preview-title').textContent==='wide.md',
      'An overflowing '+(scroller===code?'code block':'table')+' keeps horizontal arrow keys for native scrolling rather than changing files.');
  }
}finally{horizontal.close();}

const filtered=await fixture('#view=files&root=outputs&folder=run',{deck:true,entries:[
  {name:'nested',kind:'folder',gitState:'tracked'},
  {name:'keep-first.png',gitState:'tracked'},{name:'keep-hidden.png',gitState:'untracked'},
  {name:'other.png',gitState:'tracked'},{name:'keep-last.png',gitState:'tracked'},
]});
try{
  const {w,doc,click,settle}=filtered;
  click('[data-file-filter="tracked"]');
  const search=doc.querySelector('[data-local-search]');search.value='keep';search.dispatchEvent(new w.Event('input',{bubbles:true}));
  click('[data-file="run/keep-last.png"]');await settle();
  check(doc.querySelector('[data-preview-position]').textContent==='2 of 2','The reader uses the folder search and Git filter rather than quietly adding hidden files.');
  click('[data-preview-close]');await settle();
  check(doc.querySelector('[data-local-search]')?.value==='keep'&&doc.querySelector('[data-file-filter="tracked"]')?.getAttribute('aria-pressed')==='true'
    &&new URLSearchParams(w.location.hash.slice(1)).get('filter')==='tracked','Back restores the folder search and Git filter used to create the sequence.');
}finally{filtered.close();}

const deniedDeck=await fixture('#view=files&root=outputs&folder=run',{deck:true,entries:['one.png','two.png','three.png','four.png']});
try{
  const {w,doc,state,created,revoked,requests,click,settle}=deniedDeck;
  click('[data-file="run/two.png"]');await settle();state.status=403;w.NowFilePreview.refresh();await settle();
  check(!doc.querySelector('[data-file-deck] img')&&doc.querySelector('[data-preview-actions]').hidden
    &&doc.querySelector('[data-preview-status]').textContent==='Access unavailable'&&created.length===revoked.length,'A denied file wipes images across the whole reader and hides all content actions.');
  const reads=requests.filter(row=>row.url.pathname.endsWith('/content')).length;
  click('[data-preview-next]');await settle();click('[data-preview-next]');await settle();
  check(requests.filter(row=>row.url.pathname.endsWith('/content')).length===reads&&!doc.querySelector('[data-file-deck] img'),'After denial, moving to an unbuilt neighbor cannot restart private reads or restore cached image bytes.');
  click('[data-preview-close]');await settle();
  check(!new URLSearchParams(w.location.hash.slice(1)).has('file'),'Closing a denied reader leaves a folder route rather than remembering the denied private file.');
}finally{deniedDeck.close();}

const lateDeck=await fixture('#view=files&root=outputs&folder=run',{deck:true,entries:['slow.png','next.txt','third.bin','last.png']});
try{
  const {w,doc,state,requests,created,revoked,click,settle}=lateDeck;
  let finish;state.files.set('run/slow.png',{hold:new Promise(resolve=>{finish=resolve;})});
  state.files.set('run/next.txt',{mime:'text/plain',bytes:encoder.encode('Next file')});
  state.files.set('run/third.bin',{mime:'application/octet-stream'});
  click('[data-file="run/slow.png"]');await settle();
  click('[data-preview-next]');await settle();click('[data-preview-next]');await settle();
  const slow=requests.find(row=>row.url.searchParams.get('path')==='run/slow.png'&&row.method==='GET');
  check(slow?.signal.aborted&&doc.querySelector('#file-preview-title').textContent==='third.bin','Moving beyond the retained neighbor aborts the old pending body without changing the selected filename.');
  click('[data-preview-close]');await settle();const before=created.length;finish();await settle();
  check(!doc.querySelector('[data-file-deck]')&&created.length===before&&state.cancelled>0&&revoked.length===created.length,'A late body after closure is canceled and cannot recreate a reader or allocate another image URL.');
  check(!new URLSearchParams(w.location.hash.slice(1)).has('file'),'Late content completion does not rewrite the restored folder route.');
}finally{lateDeck.close();}

const fallbackDeck=await fixture(fileRoute('run/only.png'),{deck:true,folderStatus:503});
try{
  await fallbackDeck.settle();
  const {w,doc,click,settle}=fallbackDeck,length=w.history.length;
  check(doc.querySelector('[data-preview-position]')?.textContent==='1 of 1'&&doc.querySelector('[data-file-deck] img'),'A direct file still opens as a one-file reader when its parent listing is unavailable.');
  check(doc.querySelector('[data-preview-position]').hidden&&doc.querySelector('[data-preview-previous]').hidden&&doc.querySelector('[data-preview-next]').hidden
    &&doc.querySelector('[data-preview-previous]').disabled&&doc.querySelector('[data-preview-next]').disabled,'A one-file fallback hides its redundant count and exposes no phantom sibling navigation.');
  click('[data-preview-close]');await settle();
  check(w.history.length===length&&new URLSearchParams(w.location.hash.slice(1)).get('folder')==='run'&&!doc.querySelector('[data-file-deck]'),'Closing a fresh deep link replaces it with its parent without adding overlay history.');
}finally{fallbackDeck.close();}

const jsonPreview=await fixture('#view=files&root=outputs&folder=run',{deck:true});
try{
  const {w,doc,state,requests,settle}=jsonPreview;
  const minified='{"ready":true,"files":[{"name":"<img src=x onerror=unsafe()>","bytes":12}]}';
  const invalid='{"ready":true, unfinished}';
  const precise='{"integer":9007199254740993,"decimal":0.1234567890123456789}';
  const multibyte=JSON.stringify({note:'é'.repeat(32768)});
  const expanded='{"a":'.repeat(800)+'0'+'}'.repeat(800);
  for(const [name,text]of [['plan.JSON',minified],['invalid.json',invalid],['precise.json',precise],['same.txt',minified],['large.json',multibyte],['expanded.json',expanded]])
    state.files.set('run/'+name,{mime:'text/plain; charset=utf-8',bytes:encoder.encode(text)});
  const open=async name=>{const path='run/'+name;w.NowFilePreview.open({root:'outputs',path,paths:[path]});await settle();return doc.querySelector('[data-file-deck]');};
  const host=await open('plan.JSON'),source=new URL(host.querySelector('[data-preview-open]').href),download=new URL(host.querySelector('[data-preview-download]').href);
  check(host.querySelector('pre')?.textContent===JSON.stringify(JSON.parse(minified),null,2)&&host.querySelector('pre').textContent.includes('\n  "ready": true'),
    'A small minified JSON attachment displays two-space indentation, including uppercase filename extensions.');
  check(!host.querySelector('pre img,[onerror]')&&host.querySelector('pre').textContent.includes('<img src=x onerror=unsafe()>'),
    'Formatted JSON remains literal text rather than rendering values as objects or executable markup.');
  check(source.pathname==='/api/v1/files/content'&&source.searchParams.get('root')==='outputs'&&source.searchParams.get('path')==='run/plan.JSON'&&!source.searchParams.has('download')
    &&download.pathname===source.pathname&&download.searchParams.get('path')===source.searchParams.get('path')&&download.searchParams.get('download')==='1'
    &&new TextDecoder().decode(state.files.get('run/plan.JSON').bytes)===minified&&host.querySelector('[data-preview-meta]').textContent===encoder.encode(minified).byteLength+' B'
    &&requests.filter(row=>row.url.searchParams.get('path')==='run/plan.JSON').every(row=>row.method==='GET'||row.method==='HEAD'),
    'JSON display formatting preserves the original source/download URLs, source bytes and measured size without any write request.');
  check((await open('invalid.json')).querySelector('pre')?.textContent===invalid,'Invalid JSON keeps its raw text without a parse error replacing the preview.');
  check((await open('precise.json')).querySelector('pre')?.textContent==='{\n  "integer": 9007199254740993,\n  "decimal": 0.1234567890123456789\n}',
    'JSON indentation preserves the original integer and decimal tokens without rounding values through JavaScript numbers.');
  check((await open('same.txt')).querySelector('pre')?.textContent===minified,'JSON-looking content in a .txt file retains its literal formatting.');
  check(encoder.encode(multibyte).byteLength>65536&&multibyte.length<65536&&(await open('large.json')).querySelector('pre')?.textContent===multibyte,
    'The 64 KiB JSON formatting limit counts input bytes rather than just Unicode character length.');
  check(encoder.encode(expanded).byteLength<=65536&&JSON.stringify(JSON.parse(expanded),null,2).length>1048576
    &&(await open('expanded.json')).querySelector('pre')?.textContent===expanded,
    'A small source whose indented display exceeds one MiB falls back to the raw JSON text.');
}finally{jsonPreview.close();}

const resultContent='/api/v1/results/result-1/files/content';
const result=await fixture('#view=now&item=errand%3Aresult-1',{deck:true,contentRoute:resultContent});
try{
  const {w,doc,state,requests,copied,scriptReviews,click,settle}=result,detail=doc.getElementById('detail'),overview=doc.getElementById('overview');
  const paths=['notes/report.md','scripts/check.ps1','logs/final.txt'],selected=[];let closed=0;
  detail.hidden=false;detail.inert=false;
  state.files.set(paths[0],{mime:'text/plain',bytes:encoder.encode('# Result notes\n\nReadable attachment.')});
  state.files.set(paths[1],{mime:'text/plain',bytes:encoder.encode('Write-Output "Review only"')});
  state.files.set(paths[2],{mime:'text/plain',bytes:encoder.encode('Final log')});
  const options={root:'result:result-1',path:paths[1],paths,
    contentUrl:(path,download)=>resultContent+'?'+new URLSearchParams({path,...(download?{download:'1'}:{})}),
    shareUrl:path=>new URL('/#'+new URLSearchParams({view:'now',item:'errand:result-1',resultFile:path}),w.location.origin).href,
    closeLabel:'Back to result',background:detail,allowScript:false,onSelect:path=>selected.push(path),onClose:()=>closed++};
  w.NowFilePreview.open(options);await settle();
  const host=doc.querySelector('[data-file-deck]'),copy=host.querySelector('[data-preview-copy]');
  check(host.querySelector('#file-preview-title').textContent==='check.ps1'&&host.querySelector('[data-preview-position]').textContent==='2 of 3'
    &&host.querySelector('pre')?.textContent.includes('Review only'),'A result reader opens the selected attachment at its explicit position without deriving sibling paths from its parent folder.');
  check(requests.filter(row=>row.url.pathname===resultContent&&row.method==='HEAD').map(row=>row.url.searchParams.get('path')).sort().join('|')===[...paths].sort().join('|')
    &&requests.filter(row=>row.url.pathname===resultContent&&row.method==='GET').length===3
    &&!requests.some(row=>row.url.pathname==='/api/v1/files/content'),'Every result attachment uses its protected custom endpoint for HEAD and GET, including files in different directories.');
  check(detail.inert===true&&!overview.inert&&host.querySelector('[data-preview-close]').getAttribute('aria-label')==='Back to result',
    'A result preview makes the supplied detail surface inert and labels its close control for that result.');
  check(new URL(host.querySelector('[data-preview-open]').href).pathname===resultContent
    &&new URL(host.querySelector('[data-preview-download]').href).searchParams.get('download')==='1'
    &&host.querySelector('[data-preview-download]').download==='check.ps1','Open and Download use the result URL adapter and preserve the selected filename.');
  check(host.querySelector('[data-preview-script]').hidden&&!host.querySelector('[data-preview-meta]').hidden,
    'Disabling scripts leaves the token-free file metadata visible and removes the Review and run action.');
  host.querySelector('[data-preview-script]').dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  check(scriptReviews.length===0,'A synthetic click cannot launch a result attachment as a PowerShell script when scripts are disabled.');
  copy.click();await settle();
  const shared=new URL(copied.at(-1)),params=new URLSearchParams(shared.hash.slice(1));
  check(shared.origin===w.location.origin&&shared.search===''&&params.get('view')==='now'&&params.get('item')==='errand:result-1'&&params.get('resultFile')===paths[1],
    'Copy link uses the absolute result-detail route rather than a filesystem root or incidental browser query.');
  click('[data-preview-next]');await settle();
  check(host.querySelector('#file-preview-title').textContent==='final.txt'&&selected.join('|')===paths[2],
    'Paging result attachments notifies the caller with the exact canonical attachment path.');
  check(w.NowFilePreview.select(options.root,paths[0])&&!w.NowFilePreview.select(options.root,'private/unlisted.txt'),'Route synchronization accepts an approved result attachment and rejects paths outside the explicit sequence.');
  await settle();
  check(host===doc.querySelector('[data-file-deck]')&&host.querySelector('article h1')?.textContent==='Result notes'&&selected.length===1,
    'Route synchronization retains the existing native reader and does not create another selection callback.');
  w.NowFilePreview.open({...options,path:paths[0]});await settle();
  check(host===doc.querySelector('[data-file-deck]'),'Opening the same result adapter reuses its existing reader.');
  doc.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await settle();
  check(!w.NowFilePreview.active()&&detail.inert===false&&!overview.inert&&closed===1,'Escape closes the result reader once and restores the detail surface’s prior interactivity.');
  detail.inert=true;w.NowFilePreview.open({...options,path:paths[0]});await settle();w.NowFilePreview.stop();
  check(detail.inert===true&&closed===1,'External teardown restores a previously inert result surface without calling its navigation close callback.');
}finally{result.close();}

for(const invalid of [()=>undefined,()=> 'javascript:alert(1)',()=> 'https://foreign.example/files',()=> 'https://user:password@fixture.example.ts.net/files',()=>{throw new Error('Unavailable');},(path,download)=>download?undefined:resultContent+'?path='+encodeURIComponent(path)]){
  const refused=await fixture('#view=now',{deck:true,contentRoute:resultContent});
  try{
    refused.w.NowFilePreview.open({root:'result:result-1',path:'notes/readme.txt',paths:['notes/readme.txt'],contentUrl:invalid});await refused.settle();
    const host=refused.doc.querySelector('[data-file-deck]');
    check(host.querySelector('[data-preview-status]').textContent==='File unavailable'&&host.querySelector('[data-preview-actions]').hidden
      &&!host.querySelector('[data-preview-open]').hasAttribute('href')&&!host.querySelector('[data-preview-download]').hasAttribute('href')
      &&!refused.requests.some(row=>row.url.pathname.endsWith('/content')),'A missing, unsafe, foreign, credentialed or failing content URL produces a safe unavailable reader without sending a request.');
  }finally{refused.close();}
}

for(const invalid of [()=>undefined,()=> 'javascript:alert(1)',()=> 'https://foreign.example/result',()=> 'https://user@fixture.example.ts.net/result',()=> 'https://fixture.example.ts.net/result\nInjected']){
  const refused=await fixture('#view=now',{deck:true,contentRoute:resultContent});
  try{
    refused.state.mime='text/plain';refused.state.bytes=encoder.encode('Safe result attachment');
    refused.w.NowFilePreview.open({root:'result:result-1',path:'notes/readme.txt',paths:['notes/readme.txt'],contentUrl:path=>resultContent+'?path='+encodeURIComponent(path),shareUrl:invalid});await refused.settle();
    const host=refused.doc.querySelector('[data-file-deck]'),copy=host.querySelector('[data-preview-copy]');
    copy.dispatchEvent(new refused.w.MouseEvent('click',{bubbles:true}));await refused.settle();
    check(host.querySelector('pre')?.textContent==='Safe result attachment'&&copy.disabled&&refused.copied.length===0
      &&host.querySelector('[data-preview-status]').textContent==='Copy unavailable','An invalid share URL cannot reach the clipboard, while a safe result attachment remains readable.');
  }finally{refused.close();}
}

const explicit=await fixture('#view=now',{deck:true,contentRoute:resultContent});
try{
  const {w,doc,requests,settle}=explicit;
  const options={root:'result:result-1',path:'nested/safe.txt',paths:['../hidden.txt','nested/safe.txt','nested/safe.txt','other/final.txt','bad\\name.txt','.git/config'],
    contentUrl:path=>resultContent+'?path='+encodeURIComponent(path)};
  w.NowFilePreview.open(options);await settle();
  check(doc.querySelector('[data-preview-position]').textContent==='1 of 2'&&requests.filter(row=>row.url.pathname===resultContent&&row.method==='HEAD').map(row=>row.url.searchParams.get('path')).join('|')==='nested/safe.txt|other/final.txt',
    'An explicit attachment sequence filters noncanonical paths and duplicate entries while retaining valid nested paths in source order.');
  w.NowFilePreview.stop();const before=requests.length;
  w.NowFilePreview.open({...options,path:'unlisted/secret.txt'});await settle();
  check(doc.querySelector('[data-preview-status]').textContent==='File unavailable'&&requests.length===before&&!w.NowFilePreview.select(options.root,'unlisted/secret.txt'),
    'A selected path outside the explicit attachment whitelist is never appended or fetched.');
}finally{explicit.close();}

console.log(`${checks} file preview, root routing, bounded read and privacy checks passed.`);
