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
const until=async condition=>{const deadline=Date.now()+5000;while(!condition()&&Date.now()<deadline)await pause();assert.ok(condition(),'asynchronous route transition settled');};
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
    const value=sample();
    if(mode==='binned'||mode==='binned-empty')value.distributions={edgesBytes:[100000,200000,400000,800000,1600000,3200000],counts:{codex:[0,0,2,2,0],gemini:[1,2,2,1,2],claude:[0,0,1,1,0]}};
    if(mode==='binned-empty'){value.metrics.gemini={count:0,median:0,p90:0,total:0};value.distributions.counts.gemini=[0,0,0,0,0];}
    if(mode==='empty'){for(const id of ['codex','gemini','claude'])value.metrics[id]={count:0,median:0,p90:0,total:0};Object.assign(value.claudeFormats,{currentSchemaCount:0,wholeRecords:0,shardedRecords:0});}
    const payload=mode==='malformed'?'not JSON':mode==='invalid'?JSON.stringify({...value,measure:'tokens'}):JSON.stringify(value);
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
  check(h.doc.querySelectorAll('[role="tablist"]').length===1&&[...h.doc.querySelectorAll('[role="tab"]')].map(e=>e.textContent).join(',')==='Sizes,Structure,Sources',
    'One level of navigation names the three comparison panels, without metric or vendor tab rows.');
  check(h.doc.querySelectorAll('[data-storage-values]').length===3&&h.doc.querySelector('[data-storage-values="claude"]').textContent.includes('2 records')
    &&h.doc.querySelector('[data-storage-values="codex"]').textContent.includes('500 kB')&&h.doc.querySelector('[data-storage-values="gemini"]').textContent.includes('8 MB'),
    'Sizes shows every population count and median, percentile and collection value together.');
  check(h.doc.querySelectorAll('[data-quantile="median"]').length===3&&h.doc.querySelectorAll('[data-quantile="p90"]').length===3
    &&!h.doc.querySelector('[data-storage-distribution]')&&!h.doc.querySelector('.ssr-sizes').textContent.includes('unavailable'),
    'A report without bins shows measured quantile markers and never fabricates a distribution.');
  check(h.doc.querySelectorAll('.ssr-axis text').length===3,'The shared logarithmic axis uses three spaced labels for phone readability.');
  check(!h.doc.querySelector('.ssr-structure')&&!h.doc.querySelector('.ssr-sources')&&h.doc.querySelectorAll('[role="tabpanel"]').length===1,
    'Only Sizes occupies the panel, rather than stacking every report section below the chart.');
  check(h.doc.querySelector('[role="tabpanel"]').tabIndex===0,'Keyboard Tab can reach the active report content as well as its selected tab.');
  h.scroll(270);h.doc.querySelector('[data-storage-part="structure"]').click();
  check(h.U.state().part==='structure'&&h.scroll()===0&&h.doc.activeElement.dataset.storagePart==='structure'
    &&h.doc.querySelector('[role="tabpanel"]').getAttribute('aria-labelledby')==='ssr-part-structure',
    'Structure starts at its own position and retains accessible selection and keyboard focus.');
  check(h.doc.querySelectorAll('[data-structure-vendor]').length===3&&h.doc.querySelectorAll('[data-structure-cell]').length===9
    &&h.doc.querySelector('[data-structure-cell="record:claude"]').textContent.includes('same_as')
    &&h.doc.querySelector('[data-structure-cell="storage:claude"]').textContent.includes('Head + row shards'),
    'All vendors remain in the three shared Source, Record and Storage rows, with Claude references and shards explicit.');
  check(!h.doc.querySelector('.ssr-sizes')&&!h.doc.querySelector('[data-storage-vendor]')&&!h.doc.querySelector('[data-storage-stat]'),
    'Structure has no hidden vendor selector or second row of tabs.');
  h.doc.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'End',bubbles:true}));
  check(h.U.state().part==='sources'&&h.doc.activeElement.dataset.storagePart==='sources'
    &&h.doc.querySelector('.ssr-sources').textContent.includes('nest agents')&&h.doc.querySelector('.ssr-sources').textContent.includes('aaaaaaaaaaaa')
    &&h.doc.querySelector('.ssr-sources').textContent.includes('Binned distribution unavailable'),
    'Sources owns provenance, scope and missing-bin context, reachable through the same keyboard control.');
  h.scroll(85);h.doc.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Home',bubbles:true}));
  check(h.U.state().part==='sizes'&&h.doc.activeElement.dataset.storagePart==='sizes'&&h.scroll()===270,
    'Home restores Sizes and its independent position without moving the surrounding Usage view.');
  h.doc.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
  check(h.U.state().part==='sources'&&h.scroll()===85,'Arrow navigation wraps and restores a previously read Sources position.');
  h.doc.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  check(h.U.state().part==='sizes'&&h.w.location.hash==='#view=usage&report=session-storage'&&h.requests.length===1,
    'Panel changes use the current report history entry and never reread or scan the archives.');
  check(![...h.doc.querySelectorAll('#session-storage-report *')].some(e=>/overflow-y-(?:auto|scroll)|h-dvh/.test(e.className?.baseVal??e.className??'')),
    'The report creates no inner vertical scroll region or viewport-height panel.');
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
  h.doc.querySelector('[data-storage-back]').click();await until(()=>!h.U.active());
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
    f.doc.querySelector('[data-storage-back]').click();await until(()=>!f.U.active());
    check(!f.U.active()&&f.w.location.hash==='#view=usage'&&!f.doc.getElementById('usage').hidden,'A direct-link '+mode+' failure still returns safely to Usage.');
    check(f.errors.length===0,'The '+mode+' failure raises no DOM exception.');
  }finally{f.dom.window.close();}
}

const binned=fixture('#view=usage&report=session-storage','binned');
try{
  await pause();
  check(binned.doc.querySelectorAll('[data-storage-distribution]').length===3&&binned.doc.querySelector('.ssr-sizes').textContent.includes('common 0–50% scale'),
    'Measured bins draw three distributions with the same percent scale, rather than independently normalizing peaks.');
  check(binned.doc.querySelector('[data-storage-bin-summary="codex"]').textContent.includes('400000 to 800000 bytes: 2 records (50%)')
    &&binned.doc.querySelector('[data-storage-bin-summary="gemini"]').textContent.includes('1 records (12.5%)'),
    'Assistive technology receives the actual size ranges, bin counts and normalized frequencies.');
  check([...binned.doc.querySelectorAll('[data-storage-bin-summary]')].every(summary=>summary.classList.contains('left-0')&&summary.classList.contains('top-0')&&summary.parentElement.classList.contains('relative')),
    'Visually hidden bin summaries are explicitly anchored inside their chart rows rather than widening the mobile viewport from a static absolute position.');
  const polygons=[...binned.doc.querySelectorAll('[data-storage-distribution]')].map(node=>node.getAttribute('points').split(' ').map(pair=>pair.split(',').map(Number)));
  check(polygons.every(points=>points[0][0]===polygons[0][0][0]&&points.at(-1)[0]===polygons[0].at(-1)[0])
    &&Math.abs(Math.min(...polygons[0].map(p=>p[1])))<1e-8&&Math.abs(Math.min(...polygons[1].map(p=>p[1]))-28)<1e-8,
    'Histogram outlines use the measured shared log-bin positions and keep a half-height peak half as tall.');
  binned.doc.querySelector('[data-storage-part="sources"]').click();
  check(!binned.doc.querySelector('.ssr-sources').textContent.includes('Binned distribution unavailable'),
    'Sources does not claim bins are unavailable after a validated distribution was supplied.');
}finally{binned.dom.window.close();}

const emptyBins=fixture('#view=usage&report=session-storage','binned-empty');
try{await pause();emptyBins.doc.querySelector('[data-storage-part="sources"]').click();const description=emptyBins.doc.querySelector('[data-storage-source="gemini"]').textContent;
  check(description.includes('No records')&&!description.includes('unavailable'),'A valid binned snapshot with an empty provider identifies no records rather than a missing distribution.');}
finally{emptyBins.dom.window.close();}

const empty=fixture('#view=usage&report=session-storage','empty');
try{await pause();check(empty.doc.querySelectorAll('[data-storage-row]').length===3&&!empty.doc.querySelector('[data-quantile]')
  &&!empty.doc.querySelector('[data-storage-distribution]')&&!/NaN|Infinity/.test(empty.doc.querySelector('.ssr-sizes').innerHTML),
  'Empty measured populations remain visible without invalid logarithmic markers or fabricated shapes.');}
finally{empty.dom.window.close();}

const denied=fixture('#view=usage&report=session-storage');
try{await pause();denied.mode('denied');await denied.U.refresh();check(denied.U.state().measuredAt===null&&!denied.doc.querySelector('[data-storage-row]'),'Access denial removes a previously loaded private report rather than showing cached data.');}
finally{denied.dom.window.close();}
console.log(checks+' native session storage UI checks passed.');
