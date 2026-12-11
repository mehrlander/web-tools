/* A dated, owner-protected storage report inside Usage. No archive scans. */
(() => {
  'use strict';
  const ROUTE='#view=usage&report=session-storage';
  const ENDPOINT='/api/v1/files/content?root=outputs&path=reports%2Fsession-storage-comparison.json';
  const MAX_BYTES=64*1024;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const names={codex:'Codex',gemini:'Gemini',claude:'Claude'};
  const parts={sizes:'Sizes',structure:'Structure',sources:'Sources'};
  const colors={codex:'#349181',gemini:'#3177b8',claude:'#c28660'};
  const icon=(kind)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true" class="size-5">${kind==='back'?'<path d="m14 5-7 7 7 7"/>':kind==='refresh'?'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/>':'<path d="m9 5 7 7-7 7"/>'}</svg>`;
  const mark=id=>window.assistantMark?.svg?.(id,{className:'size-5 shrink-0'})||'';
  const node=()=>document.getElementById('session-storage-report');
  const usage=()=>document.getElementById('usage');
  const panel=()=>document.getElementById('panel-usage')||usage()?.parentElement;
  const scroll=()=>window.NowViews?.scrollPosition?.('usage')??panel()?.scrollTop??0;
  const scrollTo=value=>{if(window.NowViews?.scrollTo)window.NowViews.scrollTo(value,'usage');else if(panel())panel().scrollTop=value;};
  const wantsReport=()=>{const params=new URLSearchParams(location.hash.slice(1));return params.get('view')==='usage'&&params.get('report')==='session-storage';};
  let shown=false,report=null,part='sizes',status='initial',errorCode='',loading=null;
  const partScroll={sizes:0,structure:0,sources:0};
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
    const source={codex:['State SQLite','Rollout JSONL'],gemini:['Summary SQLite','Trajectory JSONL'],claude:['Main + subagents','Tool outputs']};
    const record={codex:['Native events','Retained revisions'],gemini:['Native events','Retained revisions'],claude:['Rich evidence rows','Text reuse: same_as']};
    const storage={codex:['Whole JSON','Large: gzip + chunks'],gemini:['Whole JSON','Large: gzip + chunks'],claude:['Whole JSON, or','Head + row shards']};
    const cells=(kind,labels)=>Object.keys(names).map(id=>`<div class="min-w-0" data-structure-cell="${kind}:${id}">${kind==='source'?'':sheet(id==='claude'?(kind==='record'?'rows':'shards'):(kind==='record'?'native':'packed'))}<div class="[overflow-wrap:anywhere]">${labels[id].map(label=>`<div>${esc(label)}</div>`).join('')}</div></div>`).join('');
    return `<div class="ssr-structure py-3" aria-label="Archive structure comparison">
      <div class="grid grid-cols-3 gap-3 border-b border-stone-200 pb-2">${Object.keys(names).map(id=>`<h3 class="flex min-w-0 items-center gap-1 font-medium" data-structure-vendor="${id}">${mark(id)}${names[id]}</h3>`).join('')}</div>
      <section class="border-b border-stone-200 py-2" aria-label="Sources"><h4 class="mb-1 text-xs font-medium text-stone-500">Source</h4><div class="grid grid-cols-3 gap-3">${cells('source',source)}</div></section>
      <section class="border-b border-stone-200 py-2" aria-label="Record anatomy"><h4 class="text-xs font-medium text-stone-500">Record</h4><div class="grid grid-cols-3 gap-3">${cells('record',record)}</div><div class="mt-1 text-xs text-stone-500">Conversation · tools · context · usage</div></section>
      <section class="py-2" aria-label="Physical storage"><h4 class="text-xs font-medium text-stone-500">Storage</h4><div class="grid grid-cols-3 gap-3">${cells('storage',storage)}</div></section>
      <p class="mt-2 text-xs text-stone-500">Structure only · drawings are not proportional to bytes</p>
    </div>`;
  }
  function sizes(model){
    const rows=model.rows;
    const grid=model.axis.ticks.map(tick=>`<line x1="${tick.xPercent*3}" x2="${tick.xPercent*3}" y1="0" y2="56" stroke="#d6d3d1" stroke-width=".6" vector-effect="non-scaling-stroke"/>`).join('');
    const point=(x,kind,color)=>Number.isFinite(x)?`<line data-quantile="${kind}" x1="${x*3}" x2="${x*3}" y1="4" y2="56" stroke="${color}" stroke-width="${kind==='median'?2:1.5}" ${kind==='p90'?'stroke-dasharray="3 3"':''} vector-effect="non-scaling-stroke"/>`:'';
    const plots=rows.map(row=>{
      const summary=row.histogram?`<p class="sr-only top-0 left-0" data-storage-bin-summary="${row.id}">Measured size bins for ${esc(row.name)}. Ranges include the lower bound and exclude the upper bound. ${row.histogram.bins.map(bin=>esc(`${bin.lowBytes} to ${bin.highBytes} bytes: ${bin.count} records (${new Intl.NumberFormat('en-US',{maximumSignificantDigits:4}).format(bin.percent)}%).`)).join(' ')}</p>`:'';
      const area=row.histogram?`<polygon data-storage-distribution points="${row.histogram.points.map(p=>`${p.xPercent*3},${56*(1-p.yPercent/100)}`).join(' ')}" fill="${colors[row.id]}" fill-opacity=".28" stroke="${colors[row.id]}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`:'';
      return `<li data-storage-row="${row.id}" class="relative min-w-0"><div class="flex items-baseline justify-between gap-2"><h3 class="flex items-center gap-1 font-medium">${mark(row.id)}${esc(row.name)}</h3><span class="text-xs text-stone-500">${esc(row.countLabel)} records</span></div><svg class="mt-1 block h-14 w-full" viewBox="0 0 300 56" preserveAspectRatio="none" aria-hidden="true">${grid}<line x1="0" x2="300" y1="56" y2="56" stroke="#a8a29e" vector-effect="non-scaling-stroke"/>${area}${point(row.medianXPercent,'median',colors[row.id])}${point(row.p90XPercent,'p90',colors[row.id])}</svg>${summary}</li>`;
    }).join('');
    const ticks=model.axis.ticks.filter((_,index)=>index%2===0).map(tick=>`<text x="${tick.xPercent}%" y="14" text-anchor="${tick.xPercent<1?'start':tick.xPercent>99?'end':'middle'}">${esc(tick.label)}</text>`).join('');
    return `<div class="ssr-sizes py-3" aria-label="Session record sizes">
      <div class="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><h3 class="font-medium">Record size</h3><span class="flex gap-3 text-xs text-stone-500"><span>│ Median</span><span>┊ 90th</span></span></div>
      ${model.hasDistributions?`<div class="mb-2 text-xs text-stone-500">Records per bin · common 0–${esc(model.yScale.maxPercent)}% scale</div>`:''}
      <ol class="grid list-none gap-3 p-0" aria-label="Three vendors on one logarithmic byte axis">${plots}</ol>
      <svg class="ssr-axis mt-1 block h-5 w-full fill-stone-500 text-xs" aria-hidden="true">${ticks}</svg>
      <div class="mt-1 text-xs text-stone-500">Logical JSON bytes per record · logarithmic scale</div>
      <table class="mt-3 w-full table-fixed border-collapse text-left tabular-nums" aria-label="Measured record sizes and populations"><thead class="text-xs text-stone-500"><tr><th scope="col" class="py-1 font-normal">Vendor</th><th scope="col" class="py-1 text-right font-normal">Median</th><th scope="col" class="py-1 text-right font-normal">90th</th><th scope="col" class="py-1 text-right font-normal">Collection</th></tr></thead><tbody>${rows.map(row=>`<tr data-storage-values="${row.id}" class="border-t border-stone-200"><th scope="row" class="py-2 font-medium">${esc(row.name)}<span class="block text-xs font-normal text-stone-500">${esc(row.countLabel)} records</span></th><td class="py-2 pl-1 text-right">${esc(row.medianLabel)}</td><td class="py-2 pl-1 text-right">${esc(row.p90Label)}</td><td class="py-2 pl-1 text-right">${esc(row.totalLabel)}</td></tr>`).join('')}</tbody></table>
    </div>`;
  }
  function sources(model){
    const formats=model.claudeFormats;
    return `<div class="ssr-sources py-3" aria-label="Measurement sources and scope"><dl>${model.rows.map(row=>`<div data-storage-source="${row.id}" class="grid grid-cols-[minmax(0,72px)_minmax(0,1fr)] gap-3 border-b border-stone-200 py-2"><dt class="font-medium">${esc(row.name)}</dt><dd class="min-w-0 [overflow-wrap:anywhere]">${esc(row.countLabel)} records · ${esc(row.sourceLabel)}<span class="block text-xs text-stone-500">Measured ${esc(date(row.source.measuredAt))}</span>${row.source.publishedTip?`<span class="block text-xs text-stone-500">Published revision <code>${esc(row.source.publishedTip.slice(0,12))}</code></span>`:''}${row.count===0?'<span class="mt-1 block text-xs text-stone-500">No records in this measured population.</span>':!row.histogram?'<span class="mt-1 block text-xs text-stone-500">Binned distribution unavailable. Sizes shows measured median and 90th percentile.</span>':''}</dd></div>`).join('')}</dl>
      <ul class="mt-3 grid list-disc gap-2 pl-4 text-stone-600">${model.notes.map(note=>`<li>${esc(note)}</li>`).join('')}</ul>
      ${formats?`<p class="mt-3 text-xs text-stone-500">Claude storage: ${count(formats.wholeRecords)} whole records · ${count(formats.shardedRecords)} head + row-shard records</p>`:''}
    </div>`;
  }
  function render({focusPart=false}={}){
    const target=node();if(!target)return;
    const before=shown?scroll():null;
    const focused=target.contains(document.activeElement)?document.activeElement:null;
    const focusSelector=focused===target.querySelector('h2')?'h2'
      :focused?.hasAttribute('data-storage-back')?'[data-storage-back]'
      :focused?.hasAttribute('data-storage-reload')?'[data-storage-reload]'
      :focused?.id==='ssr-panel'?'#ssr-panel'
      :focused?.id&&/^ssr-part-(?:sizes|structure|sources)$/.test(focused.id)?'#'+focused.id:null;
    const model=report&&window.NowSessionStorageModel?.overview(report);
    const failure=errorCode==='missing'?'No saved storage snapshot':errorCode==='denied'?'Storage snapshot access unavailable':'Saved storage snapshot could not be read';
    target.innerHTML=`<div class="ssr px-3 pb-6 text-sm leading-normal text-stone-800 [&_button:disabled]:opacity-50 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-emerald-700 [&_button:focus-visible]:outline-offset-1">
      <header class="ssr-header sticky top-0 z-10 -mx-3 border-b border-stone-200 bg-stone-100 px-3 pb-1">
        <div class="flex min-h-9 items-center gap-2"><button type="button" data-storage-back class="inline-flex min-h-9 cursor-pointer items-center gap-0.5 text-emerald-800" aria-label="Back to Usage">${icon('back')}<span>Usage</span></button><h2 tabindex="-1" class="min-w-0 flex-1 text-base font-medium">Session storage</h2><button type="button" data-storage-reload class="inline-flex size-9 flex-none cursor-pointer items-center justify-center text-emerald-800" aria-label="Read saved storage snapshot again" ${loading?'disabled':''}>${icon('refresh')}</button></div>
        ${model?`<div class="ssr-date pb-1 text-xs text-stone-500">Snapshot measured ${esc(date(report.measuredAt))}</div><div role="tablist" aria-label="Session storage comparison" data-no-swipe class="ssr-tabs grid h-8 grid-cols-3 gap-0.5 rounded-lg bg-stone-200 p-0.5">${Object.entries(parts).map(([id,label])=>`<button type="button" id="ssr-part-${id}" data-storage-part="${id}" role="tab" aria-selected="${part===id}" aria-controls="ssr-panel" tabindex="${part===id?0:-1}" class="h-7 min-h-7 min-w-0 cursor-pointer rounded-md px-1 text-[13px] font-medium leading-5 whitespace-nowrap ${part===id?'bg-white text-stone-900 shadow-sm':'text-stone-600 hover:text-stone-900'}">${label}</button>`).join('')}</div>`:''}
      </header>
      ${errorCode&&model?'<div class="ssr-feedback py-2 text-xs text-stone-500" role="status">Showing the dated snapshot. The saved report could not be reread.</div>':''}
      ${model?`<section id="ssr-panel" role="tabpanel" tabindex="0" aria-labelledby="ssr-part-${part}">${part==='sizes'?sizes(model):part==='structure'?structure():sources(model)}</section>`:`<div class="ssr-empty py-3 text-stone-500" role="status">${loading||status==='initial'?'Reading saved storage snapshot…':failure}</div>`}
    </div>`;
    if(before!==null)scrollTo(before);
    if(focusPart)target.querySelector(`[data-storage-part="${part}"]`)?.focus({preventScroll:true});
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
  function choose(value){
    if(!Object.hasOwn(parts,value))return;
    partScroll[part]=scroll();part=value;render({focusPart:true});scrollTo(partScroll[part]);
  }
  document.addEventListener('click',event=>{
    const entry=event.target.closest('[data-session-storage-entry]');
    if(entry&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!event.shiftKey){event.preventDefault();open(entry);return;}
    if(!event.target.closest('#session-storage-report'))return;
    if(event.target.closest('[data-storage-back]')){close();return;}
    if(event.target.closest('[data-storage-reload]')){refresh();return;}
    const tab=event.target.closest('[data-storage-part]');if(tab)choose(tab.dataset.storagePart);
  });
  document.addEventListener('keydown',event=>{
    const target=event.target.closest('#session-storage-report [role="tab"]');if(!target||event.metaKey||event.ctrlKey||event.altKey||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    const values=Object.keys(parts),index=values.indexOf(part);
    const next=event.key==='Home'?0:event.key==='End'?values.length-1:(index+(event.key==='ArrowRight'?1:-1)+values.length)%values.length;
    choose(values[next]);
  });
  window.addEventListener('hashchange',syncRoute);window.addEventListener('popstate',syncRoute);window.addEventListener('nowviewchange',syncRoute);
  window.NowSessionStorage={active:()=>shown,open,close,refresh,syncRoute,state:()=>({active:shown,part,status,errorCode,measuredAt:report?.measuredAt??null,requestCount})};
  syncRoute();
})();
