/* A dated, owner-protected storage report inside Usage. No archive scans. */
(() => {
  'use strict';
  const ROUTE='#view=usage&report=session-storage';
  const ENDPOINT='/api/v1/files/content?root=outputs&path=reports%2Fsession-storage-comparison.json';
  const MAX_BYTES=64*1024;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const names={codex:'Codex',gemini:'Gemini',claude:'Claude'};
  const metrics={median:'Median',p90:'90th percentile',total:'Collection'};
  const icon=(kind)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true" class="size-5">${kind==='back'?'<path d="m14 5-7 7 7 7"/>':kind==='refresh'?'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/>':'<path d="m9 5 7 7-7 7"/>'}</svg>`;
  const mark=id=>window.assistantMark?.svg?.(id,{className:'size-5 shrink-0'})||'';
  const node=()=>document.getElementById('session-storage-report');
  const usage=()=>document.getElementById('usage');
  const panel=()=>document.getElementById('panel-usage')||usage()?.parentElement;
  const scroll=()=>window.NowViews?.scrollPosition?.('usage')??panel()?.scrollTop??0;
  const scrollTo=value=>{if(window.NowViews?.scrollTo)window.NowViews.scrollTo(value,'usage');else if(panel())panel().scrollTop=value;};
  const wantsReport=()=>{const params=new URLSearchParams(location.hash.slice(1));return params.get('view')==='usage'&&params.get('report')==='session-storage';};
  let shown=false,report=null,metric='median',structureVendor='codex',status='initial',errorCode='',loading=null;
  let usageScroll=0,reportScroll=0,openedHere=false,requestCount=0,abort;
  const count=value=>new Intl.NumberFormat().format(value);
  function date(value){
    try{return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:report?.timeZone||'America/Los_Angeles'}).format(new Date(value));}
    catch{return 'Date unavailable';}
  }
  function sheet(kind){
    const common='class="ssr-art block h-auto w-full" viewBox="0 0 210 144" fill="none" aria-hidden="true"';
    if(kind==='native')return `<svg ${common}><g transform="matrix(.8 .152 -.336 .576 65 6)"><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M12 0H160V142H12Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M24 15H148 M24 25H130 M24 35H148 M24 45H141 M24 55H148 M24 65H135 M24 75H148 M24 85H125 M24 95H148 M24 105H143 M24 115H148 M24 125H129"/><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M0 12H148V154H0Z"/><path class="ssr-fill" fill="#e7e5e4" d="M12 25H136V43H12Z M12 49H136V84H12Z M12 90H136V112H12Z M12 118H136V141H12Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M22 32H121 M22 38H104 M22 58H126 M22 66H114 M22 74H123 M22 99H125 M22 105H101 M22 127H126 M22 134H112"/></g></svg>`;
    if(kind==='rows')return `<svg ${common}><g transform="matrix(.8 .152 -.336 .576 65 6)"><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M0 12H148V154H0Z"/><path class="ssr-fill" fill="#e7e5e4" d="M12 25H136V43H12Z M12 49H136V70H12Z M12 77H136V98H12Z M12 105H136V140H12Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M22 32H121 M22 38H104 M22 57H126 M22 64H82 M22 85H102 M22 92H70 M22 113H126 M22 120H112 M22 128H90 M22 135H121"/><path class="ssr-edge" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M121 85H143V57H135 M117 120H148V57H143"/></g></svg>`;
    if(kind==='packed')return `<svg ${common}><g transform="matrix(.9 .171 -.378 .648 50 12)"><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M0 0H104V112H0Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M12 14H91 M12 24H78 M12 34H91"/><path class="ssr-fill" fill="#e7e5e4" d="M12 46H91V66H12Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M20 51V61 M30 51V61 M40 51V61 M50 51V61 M60 51V61 M70 51V61 M80 51V61 M12 79H91 M12 89H73 M12 99H87"/><path class="ssr-edge" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M104 56H120 M120 24V88 M120 24H132 M120 56H132 M120 88H132"/><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M132 8H167V34H132Z M132 40H167V66H132Z M132 72H167V98H132Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M139 17H160 M139 24H154 M139 49H160 M139 56H154 M139 81H160 M139 88H154"/></g></svg>`;
    return `<svg ${common}><g transform="matrix(.9 .171 -.378 .648 50 12)"><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M0 0H61V110H0Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M9 14H52 M9 24H43 M9 34H52 M9 44H46 M9 54H52 M9 64H41 M9 74H52 M9 84H45 M9 94H52"/><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M83 0H162V30H83Z"/><path class="ssr-fill" fill="#e7e5e4" d="M91 9H153V21H91Z"/><path class="ssr-edge" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M122 30V39 M94 39H166 M94 39V48 M118 39V48 M142 39V48 M166 39V48"/><path class="ssr-sheet" fill="#fafaf9" stroke="#a8a29e" stroke-width="1" vector-effect="non-scaling-stroke" d="M83 48H105V105H83Z M107 48H129V105H107Z M131 48H153V105H131Z M155 48H177V105H155Z"/><path class="ssr-fill" fill="#e7e5e4" d="M88 56H100V67H88Z M112 56H124V80H112Z M136 56H148V67H136Z M160 56H172V90H160Z"/><path class="ssr-rule" stroke="#d6d3d1" stroke-width="1" vector-effect="non-scaling-stroke" d="M88 74H100 M88 83H98 M88 92H100 M112 87H124 M112 96H122 M136 74H148 M136 83H146 M136 92H148 M160 97H172"/></g></svg>`;
  }
  function structure(){
    const sources={codex:['State SQLite','Rollout JSONL'],gemini:['Summary SQLite','Trajectory JSONL'],claude:['Main + subagent transcripts','Saved tool outputs']};
    const formats=report.claudeFormats;
    return `<section class="ssr-structure mt-5" aria-labelledby="ssr-structure-title"><h3 id="ssr-structure-title" class="text-base font-medium">Record structure</h3><div class="ssr-vendors mt-2.5 mb-3.5 grid grid-cols-3 gap-0.5 rounded-[9px] bg-stone-200 p-[3px] sm:hidden" role="tablist" aria-label="Record structure vendor" data-no-swipe>${Object.keys(names).map(id=>`<button type="button" class="flex min-h-[38px] min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[7px] px-1 py-0.5 text-stone-600 aria-selected:bg-white aria-selected:text-stone-900 aria-selected:shadow-[0_1px_3px_#0002] [@media(pointer:coarse)]:min-h-11" role="tab" id="ssr-vendor-${id}" data-storage-vendor="${id}" aria-controls="ssr-structure-${id}" aria-selected="${id===structureVendor}" tabindex="${id===structureVendor?0:-1}">${mark(id)}${names[id]}</button>`).join('')}</div><div class="ssr-lanes sm:mt-3 sm:grid sm:grid-cols-3 sm:grid-rows-[repeat(4,auto)] sm:gap-4">${Object.keys(names).map(id=>`<article id="ssr-structure-${id}" class="ssr-lane ${id===structureVendor?'grid':'hidden'} gap-2 sm:row-span-4 sm:row-start-1 sm:grid sm:grid-rows-subgrid" data-storage-lane="${id}" data-selected="${id===structureVendor}" role="tabpanel" aria-labelledby="ssr-vendor-${id}"><h4 class="ssr-vendor-heading hidden items-center gap-[5px] sm:flex">${mark(id)}${names[id]}</h4><div class="ssr-source grid grid-cols-[minmax(0,110px)_minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)] sm:content-start sm:gap-[5px]"><span class="ssr-label block text-xs text-stone-500">Source</span><div>${sources[id].map(value=>`<div>${value}</div>`).join('')}</div></div><figure class="ssr-layer m-0 grid grid-cols-[minmax(0,110px)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(0,1fr)] sm:content-start sm:gap-[5px]">${sheet(id==='claude'?'rows':'native')}<figcaption class="grid min-w-0 gap-[3px] [overflow-wrap:anywhere]"><span class="ssr-label block text-xs text-stone-500">Record</span><span>${id==='claude'?'Selected rich evidence rows':'Native events + retained revisions'}</span><span class="ssr-secondary mt-[3px] block text-stone-500">Conversation · tools · context · usage</span>${id==='claude'?'<span class="ssr-secondary mt-[3px] block text-stone-500">Repeated text: <code>same_as</code></span>':''}</figcaption></figure><figure class="ssr-layer m-0 grid grid-cols-[minmax(0,110px)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(0,1fr)] sm:content-start sm:gap-[5px]">${sheet(id==='claude'?'shards':'packed')}<figcaption class="grid min-w-0 gap-[3px] [overflow-wrap:anywhere]"><span class="ssr-label block text-xs text-stone-500">Storage</span>${id==='claude'?`<span>Whole JSON${formats?` · ${count(formats.wholeRecords)} records`:''}</span><span>Head + row shards${formats?` · ${count(formats.shardedRecords)} records`:''}</span><span class="ssr-secondary mt-[3px] block text-stone-500">Per-Stop deltas · shard compaction</span>`:'<span>Whole JSON record</span><span class="ssr-secondary mt-[3px] block text-stone-500">Complete record rewritten on change</span><span class="ssr-secondary mt-[3px] block text-stone-500">Large evidence: lossless gzip + chunks</span>'}</figcaption></figure></article>`).join('')}</div><div class="ssr-label block text-xs text-stone-500">Structure only · drawings are not proportional to byte size</div></section>`;
  }
  function chart(model){
    const formatter=window.NowSessionStorageModel.formatBytes;
    return `<section class="ssr-chart-section mt-5" aria-labelledby="ssr-chart-title"><h3 id="ssr-chart-title" class="text-base font-medium">${esc(model.title)}</h3><div class="ssr-segment mt-2.5 mb-3.5 grid grid-cols-3 gap-0.5 rounded-[9px] bg-stone-200 p-[3px]" role="tablist" aria-label="Storage measure" data-no-swipe>${Object.entries(metrics).map(([id,label])=>`<button type="button" class="flex min-h-[38px] min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[7px] px-1 py-0.5 text-stone-600 aria-selected:bg-white aria-selected:text-stone-900 aria-selected:shadow-[0_1px_3px_#0002] [@media(pointer:coarse)]:min-h-11" role="tab" id="ssr-stat-${id}" data-storage-stat="${id}" aria-selected="${metric===id}" aria-controls="ssr-chart" tabindex="${metric===id?0:-1}">${label}</button>`).join('')}</div><div id="ssr-chart" role="tabpanel" aria-labelledby="ssr-stat-${metric}"><div class="ssr-axis flex items-baseline justify-between gap-2 text-xs text-stone-500" aria-hidden="true"><span>0</span><span>${esc(model.unitLabel)}</span><span>${esc(formatter(model.maxBytes))}</span></div><ol class="ssr-bars mt-2 mb-3.5 grid list-none gap-3.5 p-0" aria-label="Vendor record sizes">${model.rows.map(row=>`<li data-storage-row="${row.id}"><div class="ssr-bar-heading mb-1 flex items-center justify-between gap-3"><span class="ssr-brand flex items-center gap-[5px]">${mark(row.id)}${esc(row.name)}</span><strong class="ssr-value font-medium tabular-nums">${esc(row.valueLabel)}</strong></div><svg class="ssr-bar block h-3.5 w-full" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect class="ssr-track" fill="#e7e5e4" width="100" height="8" rx="1"/><rect class="ssr-measure" fill="#349181" width="${row.barPercent}" height="8" rx="1"/></svg><div class="ssr-row-source mt-[3px] text-xs text-stone-500">${count(row.count)} records · ${esc(row.sourceLabel)}</div></li>`).join('')}</ol></div><div class="ssr-measure-note mt-2.5" role="status" aria-live="polite">${esc(model.description)}</div><div class="ssr-secondary mt-[3px] block text-stone-500">Logical JSON bytes · not tokens or amount of work</div></section>`;
  }
  function provenance(model){
    return `<section class="ssr-scope mt-5" aria-labelledby="ssr-scope-title"><h3 id="ssr-scope-title" class="text-base font-medium">Scope and sources</h3><dl class="ssr-provenance my-3">${model.rows.map(row=>`<div class="grid grid-cols-[minmax(0,80px)_minmax(0,1fr)] gap-3 border-t border-stone-200 py-2"><dt>${esc(row.name)}</dt><dd class="m-0 [overflow-wrap:anywhere]">${count(row.count)} records · ${esc(row.sourceLabel)}<span class="ssr-secondary mt-[3px] block text-stone-500">Measured ${esc(date(row.source.measuredAt))}</span>${row.source.publishedTip?`<span class="ssr-secondary mt-[3px] block text-stone-500">Published revision <code>${esc(row.source.publishedTip.slice(0,12))}</code></span>`:''}</dd></div>`).join('')}</dl><ul class="ssr-scope-notes mt-3 mb-0 grid gap-[7px] pl-[18px] text-stone-600">${(model.notes||[]).map(note=>`<li>${esc(note)}</li>`).join('')}</ul></section>`;
  }
  function render({focusStat=false,focusVendor=false}={}){
    const target=node();if(!target)return;
    const before=shown?scroll():null;
    const focused=target.contains(document.activeElement)?document.activeElement:null;
    const focusSelector=focused===target.querySelector('h2')?'h2'
      :focused?.hasAttribute('data-storage-back')?'[data-storage-back]'
      :focused?.hasAttribute('data-storage-reload')?'[data-storage-reload]'
      :focused?.id&&/^ssr-(?:stat|vendor)-(?:median|p90|total|codex|gemini|claude)$/.test(focused.id)?'#'+focused.id:null;
    const model=report&&window.NowSessionStorageModel?.model(report,metric);
    const failure=errorCode==='missing'?'No saved storage snapshot':errorCode==='denied'?'Storage snapshot access unavailable':'Saved storage snapshot could not be read';
    target.innerHTML=`<div class="ssr px-3 pb-8 text-sm leading-normal text-stone-800 [&_button:disabled]:opacity-50 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-emerald-700 [&_button:focus-visible]:outline-offset-2"><header class="ssr-header sticky top-0 z-[2] flex min-h-11 items-center gap-2 border-b border-stone-200 bg-stone-100"><button type="button" data-storage-back class="ssr-back inline-flex min-h-11 cursor-pointer items-center justify-center gap-0.5 text-emerald-800" aria-label="Back to Usage">${icon('back')}<span>Usage</span></button><h2 tabindex="-1" class="m-0 flex-1 text-lg font-medium">Session storage</h2><button type="button" data-storage-reload class="ssr-reload inline-flex min-h-11 w-11 flex-none cursor-pointer items-center justify-center gap-0.5 text-emerald-800" aria-label="Read saved storage snapshot again" ${loading?'disabled':''}>${icon('refresh')}</button></header>${model?`<div class="ssr-date my-3 text-stone-600">Snapshot measured ${esc(date(report.measuredAt))}</div>${errorCode?'<div class="ssr-feedback py-3 text-stone-500" role="status">Showing the dated snapshot. The saved report could not be reread.</div>':''}${chart(model)}${structure()}${provenance(model)}`:`<div class="ssr-empty py-3 text-stone-500" role="status">${loading||status==='initial'?'Reading saved storage snapshot…':failure}</div>`}</div>`;
    if(before!==null)scrollTo(before);
    if(focusStat)target.querySelector(`[data-storage-stat="${metric}"]`)?.focus({preventScroll:true});
    else if(focusVendor)target.querySelector(`[data-storage-vendor="${structureVendor}"]`)?.focus({preventScroll:true});
    else if(shown&&focusSelector)target.querySelector(focusSelector)?.focus({preventScroll:true});
  }
  async function readBody(response){
    const declared=response.headers?.get('content-length');
    if(declared!==null&&declared!==undefined&&(!/^\d+$/.test(declared)||Number(declared)>MAX_BYTES))throw Error('Invalid report size');
    const reader=response.body?.getReader?.();if(!reader)throw Error('Unreadable report');
    const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
    try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>MAX_BYTES){await reader.cancel();throw Error('Report too large');}text+=decoder.decode(part.value,{stream:true});}return text+decoder.decode();}
    finally{reader.releaseLock?.();}
  }
  function refresh(){
    if(loading)return loading;
    const reloadFocused=node()?.querySelector('[data-storage-reload]')===document.activeElement;
    const controller=new AbortController();abort=controller;
    const timer=setTimeout(()=>controller.abort(),8000);
    status='loading';errorCode='';requestCount++;
    loading=Promise.resolve().then(async()=>{
      try{
        const response=await fetch(ENDPOINT,{cache:'no-store',credentials:'same-origin',signal:controller.signal});
        if(response.status===403){report=null;errorCode='denied';throw Error('Access unavailable');}
        if(!response.ok){errorCode=response.status===404?'missing':'unavailable';throw Error('Report unavailable');}
        const value=window.NowSessionStorageModel?.parse(await readBody(response));
        if(!value){errorCode='invalid';throw Error('Invalid report');}
        report=value;errorCode='';status='ready';
      }catch{status=report?'saved':'unavailable';if(!errorCode)errorCode='unavailable';}
      finally{clearTimeout(timer);loading=null;if(abort===controller)abort=null;const restoreReload=shown&&reloadFocused&&(document.activeElement===document.body||document.activeElement===document.documentElement);render();if(restoreReload)node()?.querySelector('[data-storage-reload]')?.focus({preventScroll:true});}
    });
    render();return loading;
  }
  function syncRoute(){
    const target=node(),ordinary=usage();if(!target||!ordinary)return;
    const next=wantsReport();
    if(next&&!shown){usageScroll=scroll();shown=true;ordinary.hidden=true;target.hidden=false;render();scrollTo(reportScroll);if(!report&&!loading)refresh();}
    else if(!next&&shown){reportScroll=scroll();shown=false;openedHere=false;target.hidden=true;ordinary.hidden=false;window.NowPhoneUsage?.render?.();scrollTo(usageScroll);if((window.NowViews?.current?.()||new URLSearchParams(location.hash.slice(1)).get('view'))==='usage')ordinary.querySelector('[data-session-storage-entry]')?.focus({preventScroll:true});}
    else{target.hidden=!next;ordinary.hidden=next;}
  }
  function open(anchor){
    if(!wantsReport()){usageScroll=scroll();openedHere=true;history.pushState(null,'',ROUTE);}
    window.NowViews?.setView?.('usage',false);syncRoute();
    if(anchor)node()?.querySelector('h2')?.focus({preventScroll:true});
  }
  function close(){
    if(!wantsReport())return;
    if(openedHere){openedHere=false;history.back();}
    else{history.replaceState(history.state,'','#view=usage');syncRoute();window.NowViews?.setView?.('usage',false);}
  }
  function choose(kind,value,focus=true){
    if(kind==='stat'&&Object.hasOwn(metrics,value)){metric=value;render({focusStat:focus});}
    if(kind==='vendor'&&Object.hasOwn(names,value)){structureVendor=value;render({focusVendor:focus});}
  }
  document.addEventListener('click',event=>{
    const entry=event.target.closest('[data-session-storage-entry]');
    if(entry&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey){event.preventDefault();open(entry);return;}
    if(!event.target.closest('#session-storage-report'))return;
    if(event.target.closest('[data-storage-back]')){close();return;}
    if(event.target.closest('[data-storage-reload]')){refresh();return;}
    const stat=event.target.closest('[data-storage-stat]'),vendor=event.target.closest('[data-storage-vendor]');
    if(stat)choose('stat',stat.dataset.storageStat);else if(vendor)choose('vendor',vendor.dataset.storageVendor);
  });
  document.addEventListener('keydown',event=>{
    const target=event.target.closest('#session-storage-report [role="tab"]');if(!target||event.metaKey||event.ctrlKey||event.altKey||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const kind=target.hasAttribute('data-storage-stat')?'stat':'vendor',values=Object.keys(kind==='stat'?metrics:names),value=kind==='stat'?metric:structureVendor,index=values.indexOf(value);
    const next=event.key==='Home'?0:event.key==='End'?values.length-1:(index+(event.key==='ArrowRight'?1:-1)+values.length)%values.length;
    choose(kind,values[next]);
  });
  window.addEventListener('hashchange',syncRoute);window.addEventListener('popstate',syncRoute);window.addEventListener('nowviewchange',syncRoute);
  window.NowSessionStorage={active:()=>shown,open,close,refresh,syncRoute,state:()=>({active:shown,metric,structureVendor,status,errorCode,measuredAt:report?.measuredAt??null,requestCount})};
  syncRoute();
})();
