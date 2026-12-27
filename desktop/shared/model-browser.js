// Data-only local model browser. Transport is supplied by phone or native Now.
export function mountModelBrowser(host,{transport,onContext=()=>{}}={}){
  if(!host||!transport)throw new TypeError('A model host and transport are required');
  host.classList.add(...'now-model-browser grid h-full min-h-0 min-w-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] bg-stone-100 font-sans text-base leading-[1.4] text-stone-800 [&_[hidden]]:hidden!'.split(' '));host.setAttribute('data-no-swipe','');
  const control='min-h-10 max-w-full cursor-pointer rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-inherit disabled:cursor-default disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-emerald-700 focus-visible:outline-offset-2 max-[600px]:min-h-11';
  const button=control+' hover:bg-emerald-50 aria-pressed:border-emerald-300 aria-pressed:bg-emerald-100 aria-pressed:text-emerald-900';
  const optionLabel='flex min-h-8 items-center gap-[5px] max-[600px]:min-h-[34px]',checkbox='size-[17px] accent-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-700 focus-visible:outline-offset-2';
  const heading='sticky top-0 border-b border-stone-200 bg-white px-2 py-2.5 text-left align-top text-xs text-stone-600 max-[600px]:px-[5px] max-[600px]:py-2';
  host.innerHTML=`
    <div class="now-model-tools flex min-w-0 flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50 px-3 py-2 text-sm leading-[1.4] max-[600px]:grid max-[600px]:grid-cols-[minmax(0,1fr)_auto_auto] max-[600px]:gap-1.5 max-[600px]:px-2 max-[600px]:py-[7px]">
      <label class="now-model-choice flex min-w-0 flex-[1_1_220px] items-center gap-1.5 max-[600px]:col-span-2 max-[600px]:row-start-1">Model<select aria-label="Local model" class="${control} w-full min-w-0"></select></label>
      <button type="button" data-model-refresh class="${button} max-[600px]:col-start-3 max-[600px]:row-start-1">Refresh</button>
      <label class="now-model-view-choice flex min-w-0 items-center gap-1.5 max-[600px]:col-start-1 max-[600px]:row-start-2"><span class="max-[600px]:hidden">View</span><select aria-label="Model view" class="${control} max-[600px]:w-full max-[600px]:min-w-0"><option value="overview">3D</option><option value="plan">Plan</option></select></label>
      <button type="button" data-model-dimensions aria-pressed="false" class="${button} max-[600px]:col-start-2 max-[600px]:row-start-2">Dimensions</button>
      <button type="button" data-model-save disabled class="${button} max-[600px]:col-start-3 max-[600px]:row-start-2">Save PNG</button>
    </div>
    <div class="now-model-options flex flex-wrap gap-x-4 gap-y-2 border-b border-stone-200 bg-stone-50 px-3 py-1.5 text-sm leading-[1.4] max-[600px]:grid max-[600px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] max-[600px]:gap-x-2.5 max-[600px]:gap-y-[3px] max-[600px]:px-2 max-[600px]:py-1">
      <label class="${optionLabel}"><input type="checkbox" data-option="cutaway" checked class="${checkbox}">Open walls</label><label class="${optionLabel}"><input type="checkbox" data-option="ceiling" class="${checkbox}">Ceiling</label><label class="${optionLabel}"><input type="checkbox" data-option="furniture" checked class="${checkbox}">Furniture</label><label class="${optionLabel}"><input type="checkbox" data-option="adjacent" class="${checkbox}">Adjoining spaces</label>
    </div>
    <div class="now-model-content relative min-h-0 min-w-0 overflow-hidden bg-[#edf1f2]">
      <div class="now-model-stage absolute inset-0 min-h-0 min-w-0 overflow-hidden [&_canvas]:block [&_canvas]:h-full [&_canvas]:w-full [&_canvas]:touch-none! [&_canvas]:select-none [&_canvas]:overscroll-none" aria-label="Interactive local 3D model" data-no-swipe></div>
      <button type="button" data-model-reset disabled class="absolute right-2 top-2 rounded-md border border-stone-300 bg-white/95 px-3 py-2 text-sm font-medium text-emerald-900 shadow-sm hover:bg-emerald-50 disabled:hidden">Reset view</button>
      <div class="now-model-message pointer-events-none absolute inset-x-3 top-3 text-base text-stone-600 empty:hidden" role="status"></div>
      <div class="now-model-dimensions absolute inset-0 overflow-auto bg-white px-3 pb-3 max-[600px]:px-1 max-[600px]:pb-2" hidden><table class="w-full border-collapse"><thead><tr><th scope="col" class="${heading}">Dimension</th><th scope="col" class="${heading}">Value</th><th scope="col" class="${heading}">Basis</th></tr></thead><tbody></tbody></table></div>
    </div>
    <div class="now-model-footer flex min-w-0 items-center justify-between gap-2 border-t border-stone-300 bg-stone-50 px-3 py-1.5 text-xs leading-[1.4] text-stone-600 max-[600px]:grid max-[600px]:grid-cols-[minmax(0,1fr)_auto] max-[600px]:gap-x-2 max-[600px]:gap-y-0.5 max-[600px]:px-2 max-[600px]:py-[5px]">
      <span role="status" data-model-status class="min-w-0 truncate max-[600px]:col-start-1 max-[600px]:row-start-2"></span><span class="now-model-hint whitespace-nowrap text-stone-500 max-[600px]:col-span-full max-[600px]:row-start-1" data-model-hint hidden></span><span class="model-units flex-none max-[600px]:col-start-2 max-[600px]:row-start-2"></span>
    </div>`;
  const $=s=>host.querySelector(s),choice=$('select[aria-label="Local model"]'),views=$('select[aria-label="Model view"]'),stage=$('.now-model-stage'),message=$('.now-model-message'),status=$('[data-model-status]'),units=$('.model-units'),hint=$('[data-model-hint]'),dimensions=$('.now-model-dimensions'),save=$('[data-model-save]');
  let active=false,closed=false,selected='',documentValue=null,viewer=null,job=null,generation=0,rendererModule=null,viewerJob=null,dimensionsOpen=false;
  const defaults={cutaway:true,ceiling:false,furniture:true,adjacent:false};
  const valid=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(id);
  const route=()=>new URLSearchParams(location.hash.slice(1));
  const stored=()=>{try{return localStorage.getItem('now-model-selection')||''}catch{return ''}};
  const remember=id=>{try{localStorage.setItem('now-model-selection',id)}catch{}};
  const setStatus=text=>{status.textContent=String(text||'')};
  function updateHint(){hint.hidden=!documentValue||dimensionsOpen;hint.textContent=views.value==='plan'?'Drag to pan · Pinch or scroll to zoom':'Drag to rotate · Pinch or scroll to zoom'}
  const options=()=>Object.fromEntries([...host.querySelectorAll('[data-option]')].map(input=>[input.dataset.option,input.checked]));
  function syncOptions(){const value=viewer?.getDiagnostics?.().options;if(value)for(const input of host.querySelectorAll('[data-option]'))if(typeof value[input.dataset.option]==='boolean')input.checked=value[input.dataset.option]}
  function writeRoute(){const params=route();params.set('view','models');params.set('model',selected);if(views.value!=='overview')params.set('preset',views.value);else params.delete('preset');history.replaceState(history.state,'','#'+params)}
  function disposeViewer(){viewer?.dispose();viewer=null;stage.replaceChildren();$('[data-model-reset]').disabled=save.disabled=true;hint.hidden=true}
  function rowValue(row){if(typeof row.value_text==='string')return row.value_text;const n=Number(row.value_ft??row.feet??row.value);if(!Number.isFinite(n))return '';const approximate=row.status==='estimated',inches=approximate?Math.round(n*2)*6:Math.round(n*12);return `${approximate?'≈ ':''}${Math.floor(inches/12)} ft ${inches%12} in`}
  function fillDimensions(scene){const body=$('tbody');body.replaceChildren();for(const row of scene.dimensions||[]){const tr=document.createElement('tr');for(const [index,text] of [row.label||'',rowValue(row),row.basis||row.status||''].entries()){const td=document.createElement('td');td.className='border-b border-stone-200 px-2 py-2.5 text-left align-top text-sm max-[600px]:px-[5px] max-[600px]:py-2'+(index===1?' whitespace-nowrap tabular-nums':'');td.textContent=String(text);tr.append(td)}tr.lastChild.classList.add(...(['supplied','published'].includes(row.status)?['known','text-emerald-700']:['estimate','text-amber-800']));body.append(tr)}}
  function fillViews(scene){views.replaceChildren();for(const row of [{id:'overview',label:'3D'},{id:'plan',label:'Plan'},{id:'@front',label:'Front'},{id:'@side',label:'Side'},...(scene.presets||[])]){const option=document.createElement('option');option.value=row.id;option.textContent=row.label;views.append(option)}const wanted=route().get('preset');views.value=[...views.options].some(x=>x.value===wanted)?wanted:'overview';updateHint()}
  const canRender=()=>active&&!closed&&!document.hidden&&!dimensionsOpen;
  const currentDocument=(token,doc)=>active&&!closed&&token===generation&&documentValue===doc;
  async function ensureViewer(){
    if(!canRender()){viewer?.setActive(false);$('[data-model-reset]').disabled=save.disabled=true;return}
    const token=generation,doc=documentValue;if(!doc)return;
    if(viewerJob?.token===token)return viewerJob.promise;
    const operation={token,promise:null};viewerJob=operation;
    operation.promise=(async()=>{
      try{
        if(!viewer){
          rendererModule ||= import('./model-viewer.js');const {NowModelViewer}=await rendererModule;
          if(!currentDocument(token,doc)||!canRender())return;
          const next=new NowModelViewer(stage,{onStatus:setStatus,onSelect:face=>{if(face)setStatus([face.label,face.confidence].filter(Boolean).join(' · '))}});viewer=next;
          await next.load(doc.scene);
          if(!currentDocument(token,doc)||viewer!==next)return;
          next.setOptions(defaults);next.setView(views.value);syncOptions();
        }
        if(!currentDocument(token,doc))return;
        viewer.setActive(canRender());const diagnostics=viewer.getDiagnostics();$('[data-model-reset]').disabled=save.disabled=!canRender()||!diagnostics.ready;
        if(diagnostics.ready){message.textContent='';setStatus(doc.scene.revision||'Local model')}
        else if(canRender())message.textContent='3D rendering unavailable on this device';
      }catch(error){
        if(!currentDocument(token,doc))return;
        disposeViewer();message.textContent='3D rendering unavailable on this device';setStatus('Unable to render local model');
      }finally{if(viewerJob===operation)viewerJob=null}
    })();
    return operation.promise;
  }
  async function choose(id,{updateRoute=false}={}){
    if(!active||closed||!valid(id))return;const token=++generation;job?.abort();job=new AbortController();const signal=job.signal;selected=id;choice.value=id;remember(id);documentValue=null;disposeViewer();showDimensions(false);message.textContent='Loading model…';setStatus('Reading local model');
    try{
      const doc=await transport.read(id,{signal});if(!active||closed||token!==generation)return;
      documentValue=doc;fillDimensions(doc.scene);fillViews(doc.scene);onContext(doc.model);units.textContent=doc.scene.units==='feet'?'Feet':doc.scene.units==='meters'?'Meters':String(doc.scene.units||'');
      message.textContent='';setStatus(doc.scene.revision||'Local model');await ensureViewer();
      if(currentDocument(token,doc)&&updateRoute)writeRoute();
    }catch(error){if(signal.aborted||token!==generation||!active)return;disposeViewer();documentValue=null;message.textContent=error.status===404?'Model no longer available':error.status===403?'Access unavailable':'Model unavailable';setStatus('Unable to open local model')}
  }
  async function refresh(){
    if(!active||closed)return;const token=++generation;job?.abort();job=new AbortController();const signal=job.signal;setStatus('Reading local models');
    try{const catalog=await transport.list({signal});if(!active||closed||token!==generation)return;const rows=Array.isArray(catalog.models)?catalog.models:[];choice.replaceChildren();for(const row of rows){if(!valid(row.id))continue;const option=document.createElement('option');option.value=row.id;option.textContent=String(row.name||row.id);choice.append(option)}
      if(!choice.options.length){disposeViewer();documentValue=null;choice.disabled=true;message.textContent='No local models saved';setStatus('No models');units.textContent='';return}
      choice.disabled=false;const wanted=route().get('model')||selected||stored();await choose([...choice.options].some(x=>x.value===wanted)?wanted:choice.options[0].value);
    }catch(error){if(signal.aborted||!active||token!==generation)return;message.textContent=error.status===403?'Access unavailable':'Local models unavailable';setStatus('Unable to read models')}
  }
  function showDimensions(value){dimensionsOpen=value;dimensions.hidden=!value;stage.hidden=value;$('[data-model-dimensions]').setAttribute('aria-pressed',String(value));updateHint();ensureViewer()}
  function applyView(){showDimensions(false);if(views.value==='overview')viewer?.setOptions(defaults);viewer?.setView(views.value);syncOptions()}
  function syncRoute(){
    const params=route();if(!active||params.get('view')!=='models')return;
    const wanted=params.get('model');if(valid(wanted)&&wanted!==selected){choose(wanted);return}
    if(!documentValue)return;
    const preset=params.get('preset')||'overview',next=[...views.options].some(option=>option.value===preset)?preset:'overview';
    if(views.value!==next){views.value=next;applyView()}
  }
  choice.addEventListener('change',()=>choose(choice.value,{updateRoute:true}));$('[data-model-refresh]').addEventListener('click',refresh);
  views.addEventListener('change',()=>{applyView();writeRoute()});
  $('[data-model-reset]').addEventListener('click',()=>{
    if(!viewer || !canRender())return;
    views.value='overview';applyView();writeRoute();
  });
  $('[data-model-dimensions]').addEventListener('click',()=>showDimensions(!dimensionsOpen));
  for(const input of host.querySelectorAll('[data-option]'))input.addEventListener('change',()=>viewer?.setOptions(options()));
  save.addEventListener('click',async()=>{if(!viewer)return;try{const blob=await viewer.exportPNG();if(!blob)return;const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=(selected||'model')+'.png';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{setStatus('Image export unavailable')}});
  const visibility=()=>ensureViewer();document.addEventListener('visibilitychange',visibility);
  return {setActive(value){if(closed||active===!!value)return;active=!!value;if(active)refresh();else{generation++;job?.abort();documentValue=null;disposeViewer()}},refresh,syncRoute,connection(){setStatus(documentValue?.scene?.revision||'Local models')},getDiagnostics(){return {active,selected,model:documentValue?.model,renderer:viewer?.getDiagnostics?.()||null}},dispose(){closed=true;active=false;generation++;job?.abort();documentValue=null;disposeViewer();document.removeEventListener('visibilitychange',visibility);host.replaceChildren()}};
}
