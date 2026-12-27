// The real phone layout and modules, supplied with read-only synthetic records.
// Fetching relative sources also lets Toss keep every module at the shown ref.
(async () => {
  'use strict';
  const originalFetch=window.fetch.bind(window),id='demo-repository-move',key='errand:'+id;
  const walkthrough=document.getElementById('look-walkthroughs').cloneNode(true);
  if(location.protocol==='blob:')for(const method of ['pushState','replaceState']){
    const write=history[method].bind(history);
    // A Toss frame's HTTPS base is for assets; its route belongs to this blob.
    history[method]=(state,title,value)=>{if(typeof value==='string'&&value.startsWith('#')){const target=new URL(location.href);target.hash=value;value=target.href;}return write(state,title,value);};
  }
  const report=String.raw`Repository-container migration

Result: partially completed. The anchor was renamed and the linked-worktree pointer repaired. The migration plan stopped at active-session. No apply was attempted.

PRECONDITIONS
Both checkouts were clean and matched their remote branch tips. No CLAUDE.md or AGENTS.md was present in the anchor.

ACTIONS
The anchor rename and pointer repair succeeded. The original report is retained in report.txt.

INSTALLED HELPERS
The readiness collector completed normally. The saved decisions are in plan.json and readiness.json. Both stderr files are empty.

ACTIVITY BLOCK
The plan found the inspection session in its inventory. A clean checkout does not settle whether a session is active.

FINAL LAYOUT
The sample anchor is C:\workspace\gh\project. A mentioned local folder is not an attachment.

EXACT READINESS BLOCKERS
See readiness.json for the captured blocker.
`;
  const plan={schemaVersion:1,repository:'example/project',status:'blocked',canApply:false,applyAttempted:false,blockers:['active-session'],
    completed:['rename-anchor','repair-worktree-pointer','collect-readiness'],remaining:['apply-container-plan'],
    note:'Synthetic sample. No local checkout or worker is accessed.'};
  const readiness={inspectionComplete:true,canApply:false,blockers:[{code:'active-session',message:'The inspection session remains in the saved inventory.'}]};
  const records=new Map([
    ['report.txt',new Blob([report],{type:'text/plain;charset=utf-8'})],
    ['plan.json',new Blob([JSON.stringify(plan,null,2)+'\n'],{type:'text/plain;charset=utf-8'})],
    ['readiness.json',new Blob([JSON.stringify(readiness,null,2)+'\n'],{type:'text/plain;charset=utf-8'})],
    ['plan.stderr.txt',new Blob([],{type:'text/plain;charset=utf-8'})],
    ['readiness.stderr.txt',new Blob([],{type:'text/plain;charset=utf-8'})]
  ]);
  const now=()=>new Date().toISOString(),recordedAt=new Date(Date.now()-3*3600000).toISOString();
  const sourceUrl='https://mehrlander.github.io/web-tools/desktop/Checks/errand-detail-demo.html#source=report.txt';
  const item={key,id,kind:'errand',provider:'Codex',location:'Lenovo',title:'Move example/project into a repository container',state:'failed',
    detail:'The saved plan stopped at active-session. No apply was attempted.',at:recordedAt,createdAt:recordedAt,needsAttention:true,isNew:false,url:null};
  const result={reply:report,sourceKind:'report',message:'Partially completed. The saved plan stopped at active-session; no apply was attempted.',recordedAt,sourceUrl,
    files:[...records].map(([path,blob])=>({path,name:path,bytes:blob.size}))};
  const prefix='/api/v1/results/'+id+'/files/';
  const address=value=>new URL(typeof value==='string'?value:value.url,'https://demo.invalid');
  const attachment=url=>url.pathname.startsWith(prefix)&&!/%2f|%5c/i.test(url.pathname)?records.get(decodeURIComponent(url.pathname.slice(prefix.length))):null;
  const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  window.fetch=async(input,options={})=>{
    const url=address(input),method=(options.method||input.method||'GET').toUpperCase();
    if(!url.pathname.startsWith('/api/'))return originalFetch(input,options);
    if((options.signal||input.signal)?.aborted)throw new DOMException('Aborted','AbortError');
    if(!['GET','HEAD'].includes(method))return response({error:'Read-only synthetic demo'},405);
    if(url.pathname==='/api/v1/now'&&method==='GET')return response({schemaVersion:1,machineName:'Synthetic demo',observedAt:now(),
      sources:{queueAvailable:true,recordsConnected:true,recordsSyncedAt:now(),workerState:'detected',notices:[]},items:[item],changes:[],usage:[],
      events:[{id:'demo-observation',sessionId:id,provider:'Codex',at:recordedAt,state:'failed',detail:item.detail}]});
    if(url.pathname==='/api/v1/results/'+id&&method==='GET')return response(result);
    const blob=attachment(url);
    if(blob)return new Response(method==='HEAD'?null:blob,{headers:{'Content-Type':blob.type,'Content-Length':String(blob.size),'Cache-Control':'no-store'}});
    return response({error:'No such endpoint in this synthetic demo'},404);
  };
  if(navigator.serviceWorker)navigator.serviceWorker.register=async()=>{throw new Error('Synthetic demos do not install a service worker');};
  // Native Open, Source and Download controls read the very same sample bytes.
  document.addEventListener('click',event=>{
    const anchor=event.target.closest('a[href]');if(!anchor)return;
    const url=address(anchor.href),blob=anchor.href===sourceUrl?records.get('report.txt'):attachment(url);if(!blob)return;
    event.preventDefault();const objectUrl=URL.createObjectURL(blob);
    if(anchor.hasAttribute('download')){const save=document.createElement('a');save.href=objectUrl;save.download=anchor.download||url.pathname.split('/').at(-1);save.click();}
    else window.open(objectUrl,'_blank','noopener');
    setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
  },true);
  const vendors={
    '/vendor/tailwind.js':'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4',
    '/vendor/marked.js':'https://cdn.jsdelivr.net/npm/marked@18.4.1/lib/marked.umd.js',
    '/vendor/purify.js':'https://cdn.jsdelivr.net/npm/dompurify@3.5.1/dist/purify.min.js',
    ...Object.fromEntries(['claude-mark','assistant-mark','title-tip','panel-tip','swipe-deck'].map(name=>['/vendor/'+name+'.js','../../lib/kits/'+name+'.js']))
  };
  const shared=new Set(['now-shared.js','usage-view.js','recent-usage.js','phone-info.js','errands-view.js']);
  function shareFile(path){
    const route=new URLSearchParams({view:'now',session:key,resultFile:path}),top=window.__tossTop;
    const origin=location.origin==='null'?'https://demo.invalid':location.origin;
    let outer;try{outer=new URL(/^https?:$/.test(location.protocol)?location.href:parent.location.href);}catch{outer=new URL('/web-tools/desktop/Checks/errand-detail-demo.html',origin);}
    const hash=new URLSearchParams(outer.hash.slice(1));
    const source=top?top.repo+'@'+top.ref+':'+top.path:(outer.searchParams.get('gh')||hash.get('gh')||'').split('#')[0];
    if(source){
      // Keep the renderer's source in its query, separate from the phone route.
      // A copied blob-frame address is a fresh top-level Toss, never a blob URL.
      outer=new URL('/web-tools/pages/toss-render.html',origin);outer.search='?top&gh='+encodeURIComponent(source);
      for(const [repo,ref] of Object.entries(window.__refs||{}))outer.searchParams.append('refs',repo+'@'+ref);
    }
    outer.hash=route;return outer.href;
  }
  const asset=path=>vendors[path]||(path==='/icon.svg'?'../../lib/favicon.svg':path==='/apple-touch-icon.png'?'../../apple-touch-icon.png':(shared.has(path.slice(1))?'../shared':'../phone')+path);
  const text=async path=>{const value=await originalFetch(path);if(!value.ok)throw new Error('Demo source unavailable: '+path);return value.text();};
  const load=async path=>{const script=document.createElement('script');script.textContent=await text(path);document.head.append(script);};
  try{
    const layout=new DOMParser().parseFromString(await text('../phone/index.html'),'text/html');
    const scripts=[...layout.querySelectorAll('script[src]')].map(node=>asset(node.getAttribute('src')));
    document.documentElement.className=layout.documentElement.className;document.body.className=layout.body.className;
    document.documentElement.style.fontSize='16px';document.body.style.fontSize='inherit';
    // Toss supplies utilities without a reset for arbitrary documents. This
    // demo adopts the phone's full layout, so retain its real Tailwind reset.
    const preflight=document.createElement('style');preflight.type='text/tailwindcss';preflight.textContent='@import "tailwindcss";';document.head.append(preflight);
    document.body.innerHTML=layout.body.innerHTML;document.body.append(walkthrough);
    for(const node of document.querySelectorAll('[src]'))if(node.getAttribute('src').startsWith('/'))node.setAttribute('src',asset(node.getAttribute('src')));
    for(const link of layout.querySelectorAll('link[rel="stylesheet"]')){const style=document.createElement('style');style.textContent=await text(asset(link.getAttribute('href')));document.head.append(style);}
    const params=new URLSearchParams(location.hash.slice(1));params.set('view','now');if(!params.has('session'))params.set('session',key);
    history.replaceState(history.state,'','#'+params);
    for(const path of scripts){
      await load(path);
      if(path==='../phone/file-preview.js'){
        // Only the fixture adapts blob-frame addresses. The installed phone
        // correctly uses root-relative APIs on its real Tailscale origin.
        const open=window.NowFilePreview.open;
        window.NowFilePreview.open=options=>{
          const {contentUrl,shareUrl}=options,origin=location.origin==='null'?'https://demo.invalid':location.origin;
          return open({...options,contentUrl:contentUrl&&((path,download)=>new URL(contentUrl(path,download),origin).href),
            shareUrl:shareUrl&&shareFile});
        };
      }
    }
    const title=document.querySelector('title'),label=()=>{if(!document.title.endsWith(' | Synthetic demo'))document.title+=' | Synthetic demo';};
    new MutationObserver(label).observe(title,{childList:true});label();
    document.body.removeAttribute('aria-busy');
    await load('../../lib/kits/land.js');await load('../../lib/kits/look.js');
    if(['walkthrough','look','steps','show','tap'].some(name=>params.has(name)))window.Look.fromLocation();
    else if(!params.has('resultFile'))window.Look.start(JSON.parse(walkthrough.textContent)['errand-detail']);
  }catch(error){document.body.removeAttribute('aria-busy');const note=document.createElement('p');note.setAttribute('role','status');note.textContent='The synthetic demo could not load: '+error.message;document.body.replaceChildren(note);}
})();
