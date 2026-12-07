// Data-only local model browser. Transport is supplied by phone or native Now.
export function mountModelBrowser(host,{transport,onContext=()=>{}}={}){
  if(!host||!transport)throw new TypeError('A model host and transport are required');
  host.classList.add('now-model-browser');host.setAttribute('data-no-swipe','');
  host.innerHTML=`<div class="now-model-tools"><label class="now-model-choice">Model<select aria-label="Local model"></select></label><button type="button" data-model-refresh>Refresh</button><label class="now-model-view-choice"><span>View</span><select aria-label="Model view"><option value="overview">3D</option><option value="plan">Plan</option></select></label><button type="button" data-model-dimensions aria-pressed="false">Dimensions</button><button type="button" data-model-save disabled>Save PNG</button></div><div class="now-model-options"><label><input type="checkbox" data-option="cutaway" checked>Open walls</label><label><input type="checkbox" data-option="ceiling">Ceiling</label><label><input type="checkbox" data-option="furniture" checked>Furniture</label><label><input type="checkbox" data-option="adjacent">Adjoining spaces</label></div><div class="now-model-content"><div class="now-model-stage" aria-label="Interactive local 3D model" data-no-swipe></div><div class="now-model-message" role="status"></div><div class="now-model-dimensions" hidden><table><thead><tr><th scope="col">Dimension</th><th scope="col">Value</th><th scope="col">Basis</th></tr></thead><tbody></tbody></table></div></div><div class="now-model-footer"><span role="status" data-model-status></span><span class="now-model-hint" data-model-hint hidden></span><span class="model-units"></span></div>`;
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
  function disposeViewer(){viewer?.dispose();viewer=null;stage.replaceChildren();save.disabled=true;hint.hidden=true}
  function rowValue(row){if(typeof row.value_text==='string')return row.value_text;const n=Number(row.value_ft??row.feet??row.value);if(!Number.isFinite(n))return '';const approximate=row.status==='estimated',inches=approximate?Math.round(n*2)*6:Math.round(n*12);return `${approximate?'≈ ':''}${Math.floor(inches/12)} ft ${inches%12} in`}
  function fillDimensions(scene){const body=$('tbody');body.replaceChildren();for(const row of scene.dimensions||[]){const tr=document.createElement('tr');for(const text of [row.label||'',rowValue(row),row.basis||row.status||'']){const td=document.createElement('td');td.textContent=String(text);tr.append(td)}tr.lastChild.className=['supplied','published'].includes(row.status)?'known':'estimate';body.append(tr)}}
  function fillViews(scene){views.replaceChildren();for(const row of [{id:'overview',label:'3D'},{id:'plan',label:'Plan'},...(scene.presets||[])]){const option=document.createElement('option');option.value=row.id;option.textContent=row.label;views.append(option)}const wanted=route().get('preset');views.value=[...views.options].some(x=>x.value===wanted)?wanted:'overview';updateHint()}
  const canRender=()=>active&&!closed&&!document.hidden&&!dimensionsOpen;
  const currentDocument=(token,doc)=>active&&!closed&&token===generation&&documentValue===doc;
  async function ensureViewer(){
    if(!canRender()){viewer?.setActive(false);save.disabled=true;return}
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
        viewer.setActive(canRender());const diagnostics=viewer.getDiagnostics();save.disabled=!canRender()||!diagnostics.ready;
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
  $('[data-model-dimensions]').addEventListener('click',()=>showDimensions(!dimensionsOpen));
  for(const input of host.querySelectorAll('[data-option]'))input.addEventListener('change',()=>viewer?.setOptions(options()));
  save.addEventListener('click',async()=>{if(!viewer)return;try{const blob=await viewer.exportPNG();if(!blob)return;const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=(selected||'model')+'.png';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{setStatus('Image export unavailable')}});
  const visibility=()=>ensureViewer();document.addEventListener('visibilitychange',visibility);
  return {setActive(value){if(closed||active===!!value)return;active=!!value;if(active)refresh();else{generation++;job?.abort();documentValue=null;disposeViewer()}},refresh,syncRoute,connection(){setStatus(documentValue?.scene?.revision||'Local models')},getDiagnostics(){return {active,selected,model:documentValue?.model,renderer:viewer?.getDiagnostics?.()||null}},dispose(){closed=true;active=false;generation++;job?.abort();documentValue=null;disposeViewer();document.removeEventListener('visibilitychange',visibility);host.replaceChildren()}};
}
