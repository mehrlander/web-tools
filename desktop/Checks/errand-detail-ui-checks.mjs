import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const dom=new JSDOM(read('../phone/index.html'),{url:'https://fixture.example.ts.net/#view=now&session=errand%3Aresult',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,doc=w.document,now=new Date().toISOString();
w.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});w.AbortController=AbortController;
let top=0;Object.defineProperty(w,'scrollY',{get:()=>top});w.scrollTo=(x,y)=>{top=typeof x==='object'?x.top:y;};
const timers=new Map();let timerId=0;
w.setTimeout=(fn,delay)=>{timers.set(++timerId,{fn,delay});return timerId;};w.clearTimeout=id=>timers.delete(id);
let requests=0,status=200,hold,release,preview=null,stops=0;
let result={reply:'Result: partially completed. See plan.json. CLAUDE.md is absent.\n\nPRECONDITIONS\nBoth checkouts were clean.\n\nSTATE STILL NAMING fun-main\nA saved observation.\n\nACTIONS\nThe path C:\\workspace\\fun remains. Commit '+ 'a'.repeat(40)+'. <script>untrusted</script>',
  sourceKind:'report',message:'Renamed the anchor; migration plan stopped at active-session. No apply attempted.',recordedAt:now,
  sourceUrl:'https://mehrlander.github.io/web-tools/app/?view=errands&item=result',
  files:[{name:'plan.json',path:'plan.json',bytes:258},{name:'report.md',path:'nested/report (1)#100%.md',bytes:200},{name:'empty.txt',path:'empty.txt',bytes:0},
    {name:'bad',path:'../outside.txt'},{name:'bad',path:'C:\\outside.txt'},{name:'bad',path:'/outside.txt'},{name:'duplicate',path:'plan.json'}]};
const item={key:'errand:result',id:'result',kind:'errand',provider:'Codex',location:'Lenovo',title:'Move a repository into a container',state:'failed',detail:'',at:now,createdAt:now,needsAttention:true,isNew:false};
const snapshot={schemaVersion:1,machineName:'Fixture Lenovo',observedAt:now,sources:{recordsConnected:true,workerState:'detected',notices:[]},items:[item],changes:[],events:[],usage:[]};
w.fetch=async(url,options={})=>{
  if(url.startsWith('/api/v1/results/')){
    requests++;const body=structuredClone(result),responseStatus=status;
    if(hold){const pending=hold;hold=null;await pending;}
    return{ok:responseStatus===200,status:responseStatus,json:async()=>body};
  }
  return{ok:true,status:200,headers:{get:()=>null},json:async()=>structuredClone(snapshot)};
};
w.NowFilePreview={active:()=>!!preview,open:options=>{preview=options;},select:(root,path)=>{assert.equal(root,preview.root);preview.path=path;},stop:()=>{preview=null;stops++;}};
for(const path of ['../../lib/kits/claude-mark.js','../../lib/kits/assistant-mark.js','../shared/phone-info.js','../shared/now-shared.js','../../node_modules/marked/lib/marked.umd.js','../../node_modules/dompurify/dist/purify.min.js','../phone/reading.js','../phone/views.js','../phone/phone.js'])w.eval(read(path));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
let checks=0;const check=(value,message)=>{assert.ok(value,message);checks++;};
const route=hash=>{w.history.replaceState(null,'',hash);w.dispatchEvent(new w.PopStateEvent('popstate'));};
const refresh=async()=>{await w.NowPhone.refresh();await flush();};
const change=async()=>{item.at=new Date(Date.parse(item.at)+1000).toISOString();await refresh();await flush();};
await flush();await flush();
check(doc.querySelector('[data-result-source]').textContent.includes('Saved errand report')&&doc.querySelector('[data-result-source] time').dateTime===now,'The selected report identifies its saved source and actual recorded time.');
check(doc.querySelector('[data-result-guidance]')?.textContent.includes('readiness check'), 'An active-session blocker offers a safe next step.');
check(doc.querySelector('[data-result-outcome]').textContent===result.message&&doc.querySelector('#detail .phone-status').textContent==='Needs review','The worker explanation accompanies an honest Needs review state without redundant failure wording.');
check([...doc.querySelectorAll('[data-result-report] h3')].map(node=>node.textContent).join('|')==='PRECONDITIONS|STATE STILL NAMING fun-main|ACTIONS','Plain worker headings, including a trailing checkout name, retain separate reading sections.');
check(!doc.querySelector('[data-result-report] script')&&doc.querySelector('[data-result-report]').textContent.includes('<script>untrusted</script>'),'Report HTML remains escaped after section formatting.');
check([...doc.querySelectorAll('[data-result-report] code')].some(node=>node.textContent==='C:\\workspace\\fun')&&[...doc.querySelectorAll('[data-result-report] code')].some(node=>node.textContent==='a'.repeat(40)),'Paths and full commit hashes are visually distinct, with sentence punctuation outside the code.');
check(doc.querySelectorAll('[data-result-files] [data-result-file]').length===3&&doc.querySelector('[data-result-files]').textContent.includes('Empty file'),'Only canonical unique attachments are listed, and an empty diagnostic is labeled accurately.');
check(doc.querySelector('[data-result-report] a[data-result-file="plan.json"]')&&!doc.querySelector('[data-result-report] a[href*="CLAUDE"]'),'Verified attachment mentions open; an absent instruction file never receives a fabricated link.');
const node=doc.querySelector('[data-reply]');await refresh();
check(requests===1&&doc.querySelector('[data-reply]')===node,'Unchanged polling preserves the loaded result DOM and does not fetch it again.');
const initialHistory=w.history.length;top=320;
doc.querySelector('[data-result-file="nested/report (1)#100%.md"]').click();
check(w.history.length===initialHistory+1&&preview.root==='errand:result'&&preview.paths.join('|')==='plan.json|nested/report (1)#100%.md|empty.txt','Opening an attachment creates one history entry and preserves the complete nested swipe order.');
check(preview.background===doc.querySelector('#detail')&&preview.allowScript===false&&preview.closeLabel==='Back to result','Result preview uses the focused reader background and cannot initiate scripts.');
check(preview.contentUrl('nested/report (1)#100%.md',true)==='/api/v1/results/result/files/nested/report%20%281%29%23100%25.md?download=1'&&new URL(preview.shareUrl('nested/report (1)#100%.md')).origin===w.location.origin,'Files use only the owned result endpoint and share a same-app deep link.');
preview.onSelect('empty.txt');
check(w.history.length===initialHistory+1&&new URLSearchParams(w.location.hash.slice(1)).get('resultFile')==='empty.txt','Swiping replaces the attachment route without adding Back steps.');
route('#view=now&session=errand%3Aresult');
check(!preview&&stops>0&&top===320&&doc.querySelector('[data-reply]')===node,'Returning to the same result closes the deck and preserves the report position and DOM.');
route('#view=now&session=errand%3Aresult&resultFile=outside.txt');
check(!preview&&doc.querySelector('[data-reply]').textContent.includes('not attached'),'An unknown file deep link does not open the preview or invent file access.');
route('#view=now&session=errand%3Aresult&resultFile=plan.json');
check(preview?.path==='plan.json','A valid attachment deep link opens once result metadata is available.');
route('#view=usage');check(!preview,'Leaving detail for another view tears down its file preview.');
route('#view=now&session=errand%3Aresult');
status=503;await change();
check(doc.querySelector('[data-result-retry]')&&doc.querySelector('[data-reply]').textContent.includes('could not be read'),'A read failure has a concrete retry action rather than a permanent cached error.');
status=200;doc.querySelector('[data-result-retry]').click();await flush();
check(doc.querySelector('[data-result-report]')&&!doc.querySelector('[data-result-retry]'),'A deliberate retry recovers the same focused result.');
status=409;await change();check(doc.querySelector('[data-reply]').textContent.includes('changed while it was being read'),'An immutable snapshot conflict explains why another read is needed.');
status=200;await refresh();check(doc.querySelector('[data-result-report]'),'The existing Refresh action retries a failed selected result.');
hold=new Promise(resolve=>{release=resolve;});result={...result,reply:'Older response'};
item.at=new Date(Date.parse(item.at)+1000).toISOString();await refresh();
result={...result,reply:'Newest response'};await change();release();await flush();
check(doc.querySelector('[data-result-report]').textContent.trim()==='Newest response','A late result read cannot overwrite the newer snapshot response.');
result={...result,files:[],filesUnavailable:true};await change();
check(doc.querySelector('[data-result-report]').textContent.trim()==='Newest response'&&doc.querySelector('[data-result-retry]').textContent==='Retry reading files','A failed attachment listing leaves the saved report readable with a separate retry.');
status=503;doc.querySelector('[data-result-retry]').click();await flush();
check(doc.querySelector('[data-result-report]').textContent.trim()==='Newest response'&&doc.querySelector('[data-result-retry]'),'A failed attachment retry retains the report instead of replacing it with an error screen.');
status=200;result={...result,filesUnavailable:false,files:[{path:'plan.json',bytes:258}]};await refresh();
check(doc.querySelector('[data-result-files]')&&!doc.querySelector('[data-result-retry]'),'Refresh can recover attachment metadata without hiding the report.');
result={reply:'**Legacy reply** <img src=x onerror=alert(1)>'};await change();
check(doc.querySelector('[data-result-report] strong').textContent==='Legacy reply'&&!doc.querySelector('[data-result-report] img')&&!doc.querySelector('[data-result-files]'),'Older reply-only responses still render safely without invented files.');
const markdown=w.NowReading.markdown('```text\nPRECONDITIONS\n```\n\n[unsafe](javascript:alert(1))');
check(markdown.includes('PRECONDITIONS')&&!markdown.includes('href="javascript:'),'Standard Markdown code and unsafe-link filtering remain intact.');
console.log(`${checks} errand detail checks passed.`);dom.window.close();
