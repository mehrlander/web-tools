import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM,VirtualConsole} from 'jsdom';

const source=name=>readFileSync(new URL('../phone/'+name,import.meta.url),'utf8');
const sample=()=>({schemaVersion:1,measure:'logical-json-bytes',measuredAt:'2025-06-02T01:05:00Z',timeZone:'America/Los_Angeles',
  sources:{codex:{kind:'local-cache',measuredAt:'2025-06-02T01:00:00Z'},gemini:{kind:'local-cache',measuredAt:'2025-06-02T01:00:00Z'},
    claude:{kind:'published-archive',measuredAt:'2025-06-02T01:05:00Z',publishedTip:'a'.repeat(40)}},
  metrics:{codex:{count:4,median:500000,p90:1000000,total:4000000},gemini:{count:8,median:250000,p90:2000000,total:8000000},claude:{count:2,median:750000,p90:1000000,total:1500000}},
  claudeFormats:{minimumSchema:1,maximumSchema:3,currentSchema:3,currentSchemaCount:1,wholeRecords:1,shardedRecords:1}});
const pause=()=>new Promise(resolve=>setTimeout(resolve,20));
let checks=0;
const check=(condition,message)=>{assert.ok(condition,message);checks++;};
function fixture(hash='#view=usage',initial='good'){
  const errors=[],virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error));
  const dom=new JSDOM('<main><section id="panel-usage"><div id="usage"><a data-session-storage-entry href="#view=usage&report=session-storage">Session storage</a><div id="usage-content">Weekly allowance fixture</div></div><section id="session-storage-report" hidden></section></section><button id="other">Other view</button></main>',
    {url:'https://fixture.example.ts.net/'+hash,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole});
  const w=dom.window,doc=w.document,requests=[];let mode=initial,scroll=123,usageRenders=0,cancelled=0;
  w.TextDecoder=TextDecoder;
  w.assistantMark={svg:id=>`<svg aria-hidden="true" data-brand="${id}"></svg>`};
  w.NowPhoneUsage={render(){usageRenders++;}};
  w.NowViews={current:()=>new URLSearchParams(w.location.hash.slice(1)).get('view')||'now',scrollPosition:id=>{assert.equal(id,'usage');return scroll;},scrollTo:(value,id)=>{assert.equal(id,'usage');scroll=value;},
    setView:()=>w.dispatchEvent(new w.CustomEvent('nowviewchange'))};
  w.fetch=async(url,options)=>{
    requests.push({url,options});
    if(mode==='offline')throw Error('Fixture offline');
    const status=mode==='denied'?403:mode==='missing'?404:200;
    const payload=mode==='malformed'?'not JSON':mode==='invalid'?JSON.stringify({...sample(),measure:'tokens'}):JSON.stringify(sample());
    const encoded=new TextEncoder().encode(payload);
    let done=false;
    return {ok:status===200,status,headers:new Map(mode==='declared-large'?[['content-length','65537']]:[]),body:{getReader:()=>({
      async read(){if(done)return {done:true};done=true;return {done:false,value:mode==='stream-large'?new Uint8Array(65537):encoded};},
      async cancel(){cancelled++;},releaseLock(){}
    })}};
  };
  w.eval(source('session-storage-model.js'));w.eval(source('session-storage.js'));
  return {dom,w,doc,requests,errors,U:w.NowSessionStorage,mode:value=>{mode=value;},scroll:value=>{if(value!==undefined)scroll=value;return scroll;},usageRenders:()=>usageRenders,cancelled:()=>cancelled};
}

const h=fixture();
try{
  check(h.requests.length===0&&!h.U.active()&&!h.doc.getElementById('usage').hidden,'Ordinary Usage does not read the archive report or hide its content.');
  h.doc.querySelector('[data-session-storage-entry]').click();const loadingHeading=h.doc.activeElement;await pause();
  check(h.U.active()&&h.w.location.hash==='#view=usage&report=session-storage'&&h.doc.getElementById('usage').hidden&&!h.doc.getElementById('session-storage-report').hidden,
    'The Usage entry opens a routed subview without a new main destination.');
  check(loadingHeading.tagName==='H2'&&h.doc.activeElement===h.doc.querySelector('#session-storage-report h2')&&h.doc.activeElement!==loadingHeading,
    'Async report completion restores the opening heading focus after replacing the loading DOM.');
  check(h.requests.length===1&&h.requests[0].url==='/api/v1/files/content?root=outputs&path=reports%2Fsession-storage-comparison.json'
    &&h.requests[0].options.cache==='no-store'&&h.requests[0].options.credentials==='same-origin',
    'Only the bounded same-origin saved report is requested, with HTTP caching disabled.');
  check(h.doc.querySelector('.ssr-date').textContent.includes('Jun 1, 2025')&&h.doc.querySelectorAll('[data-storage-row]').length===3,
    'The report shows its measurement day in the report timezone and all three populations.');
  const widths=()=>Object.fromEntries([...h.doc.querySelectorAll('[data-storage-row]')].map(row=>[row.dataset.storageRow,Number(row.querySelector('.ssr-measure').getAttribute('width'))]));
  check(widths().codex===2*widths().gemini&&h.doc.querySelector('[data-storage-row="claude"]').textContent.includes('2 records'),
    'Median bars preserve byte ratios on one scale and keep source population counts beside the values.');
  h.scroll(270);h.doc.querySelector('[data-storage-stat="p90"]').click();
  check(h.U.state().metric==='p90'&&widths().gemini===2*widths().codex&&h.scroll()===270
    &&h.doc.activeElement.dataset.storageStat==='p90'&&h.doc.querySelector('[data-storage-stat="p90"]').getAttribute('aria-selected')==='true',
    'The percentile control updates values, selection and focus while preserving the report position.');
  h.doc.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'End',bubbles:true}));
  check(h.U.state().metric==='total'&&h.doc.activeElement.dataset.storageStat==='total'&&h.doc.querySelector('.ssr-axis').textContent.includes('GB across records')
    &&widths().gemini===2*widths().codex,'Keyboard selection reaches collection totals with the declared common unit.');
  h.doc.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Home',bubbles:true}));
  check(h.U.state().metric==='median'&&h.doc.activeElement.dataset.storageStat==='median','Home returns to the first measure through the same accessible control.');
  h.doc.querySelector('[data-storage-vendor="claude"]').click();
  check(h.doc.querySelector('[data-storage-lane="claude"]').dataset.selected==='true'
    &&h.doc.querySelector('[data-storage-lane="claude"]').textContent.includes('Head + row shards')
    &&h.doc.querySelector('[data-storage-lane="claude"]').textContent.includes('same_as'),
    'The compact structure comparison exposes Claude row references and shard storage rather than an image of controls.');
  check(h.doc.querySelector('.ssr-scope').textContent.includes('nest agents')&&h.doc.querySelector('.ssr-provenance').textContent.includes('aaaaaaaaaaaa')
    &&h.doc.querySelector('.ssr-measure-note').textContent,'Scope retains nesting, revision provenance and the active measure definition.');
  h.w.dispatchEvent(new h.w.CustomEvent('nowviewchange'));
  check(h.doc.querySelectorAll('[data-storage-row]').length===3&&h.requests.length===1,'Routine view notifications neither replace the report nor trigger scans or repeated requests.');
  h.mode('offline');const loadingReload=h.doc.querySelector('[data-storage-reload]');loadingReload.focus();loadingReload.click();await h.U.refresh();
  check(h.U.state().status==='saved'&&h.doc.querySelector('.ssr-feedback').textContent.includes('dated snapshot')&&h.doc.querySelector('.ssr-date').textContent.includes('2025'),
    'A reread failure keeps the prior dated report and states that the reread failed.');
  check(h.doc.activeElement===h.doc.querySelector('[data-storage-reload]')&&h.doc.activeElement!==loadingReload,
    'Refresh focus returns to the new enabled control after an asynchronous reread failure.');
  h.mode('good');await h.U.refresh();
  h.doc.querySelector('[data-storage-reload]').focus();const reread=h.U.refresh();h.doc.getElementById('other').focus();await reread;
  check(h.doc.activeElement===h.doc.getElementById('other'),'An async reread does not reclaim focus after the user moves to another control.');
  h.doc.querySelector('[data-storage-back]').click();await pause();
  check(!h.U.active()&&h.w.location.hash==='#view=usage'&&h.scroll()===123&&!h.doc.getElementById('usage').hidden
    &&h.doc.activeElement.hasAttribute('data-session-storage-entry')&&h.usageRenders()>0,'Back returns to the original Usage route, position and entry focus.');
  h.U.open();await pause();
  check(h.scroll()===270&&h.U.active(),'Opening again restores the independent report position.');
  const other=h.doc.getElementById('other');other.focus();h.w.history.pushState(null,'','#view=now');h.w.dispatchEvent(new h.w.PopStateEvent('popstate'));
  check(!h.U.active()&&h.doc.activeElement===other&&h.scroll()===123,'Leaving for another main view restores Usage position without stealing focus into its inactive panel.');
  check(h.errors.length===0,'The native report raises no DOM runtime errors.');
}finally{h.dom.window.close();}

for(const mode of ['missing','denied','malformed','invalid','declared-large','stream-large']){
  const f=fixture('#view=usage&report=session-storage',mode);
  try{
    await pause();
    check(f.U.active()&&f.U.state().status==='unavailable'&&!f.doc.querySelector('[data-storage-row]')&&f.doc.querySelector('.ssr-empty').textContent,
      'The '+mode+' saved report leaves a usable dated-report destination without fabricated measurements.');
    if(mode==='stream-large')check(f.cancelled()===1,'An oversized streamed body is cancelled at the byte boundary.');
    f.doc.querySelector('[data-storage-back]').click();await pause();
    check(!f.U.active()&&f.w.location.hash==='#view=usage'&&!f.doc.getElementById('usage').hidden,'A direct-link '+mode+' failure still returns safely to Usage.');
    check(f.errors.length===0,'The '+mode+' failure raises no DOM exception.');
  }finally{f.dom.window.close();}
}

const denied=fixture('#view=usage&report=session-storage');
try{await pause();denied.mode('denied');await denied.U.refresh();check(denied.U.state().measuredAt===null&&!denied.doc.querySelector('[data-storage-row]'),'Access denial removes a previously loaded private report rather than showing cached data.');}
finally{denied.dom.window.close();}
console.log(checks+' native session storage UI checks passed.');
