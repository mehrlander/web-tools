import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
// Exercise browser orchestration without WebGL; actual pixels have a separate browser check.
const browserSource=read('../shared/model-browser.js').replace('export function','function')
  .replace("import('./model-viewer.js')",'globalThis.loadRenderer()');
const nativeSource=read('../ui/models.js').replace("import('./model-browser.js')",'globalThis.loadBrowser()');
const flush=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
let checks=0;
const check=(value,message)=>{assert.ok(value,message);checks++;};
const model=id=>({model:{id,name:id},scene:{units:'feet',revision:'Fixture '+id,dimensions:[],
  presets:[{id:'end',label:'Other end',position:[1,-1,2],target:[1,-4,1]}]}});

function fixture({pendingRead=false,pendingModule=false,native=false,hash='#view=models&model=one'}={}){
  const dom=new JSDOM('<main id="now-dashboard"><button data-native-models>Models</button></main><main id="native-models" hidden><button data-native-now>Now</button><div id="host"></div><div id="native-model-browser"></div></main>',
    {url:'https://fixture.example.ts.net/'+hash,runScripts:'outside-only'});
  const w=dom.window,host=w.document.getElementById(native?'native-model-browser':'host');
  const reads=[],loads=[],messages=[],pending=new Map(),module=deferred();
  let hidden=false,created=0,imports=0,controller;
  Object.defineProperty(w.document,'hidden',{configurable:true,get:()=>hidden});
  class Viewer{
    constructor(container){created++;this.active=true;this.options={};this.canvas=w.document.createElement('canvas');container.append(this.canvas);}
    load(scene){loads.push(scene.revision);}
    setOptions(value){Object.assign(this.options,value);}
    setView(value){this.view=value;}
    setActive(value){this.active=value;}
    getDiagnostics(){return {active:this.active,ready:this.active,view:this.view,options:this.options};}
    dispose(){this.active=false;this.canvas.remove();}
  }
  w.loadRenderer=()=>{imports++;return pendingModule?module.promise:Promise.resolve({NowModelViewer:Viewer});};
  w.eval(browserSource);
  if(native){
    const bridge=new w.EventTarget();w.chrome={webview:bridge};
    bridge.postMessage=message=>{
      messages.push(message);
      let data;
      if(message.action==='models-list')data={models:[{id:'one'},{id:'two'}]};
      else{reads.push(message.id);data=model(message.id);}
      queueMicrotask(()=>bridge.dispatchEvent(new w.MessageEvent('message',{data:{type:'model-result',requestId:message.requestId,status:200,data}})));
    };
    w.loadBrowser=async()=>({mountModelBrowser:(...args)=>{controller=w.mountModelBrowser(...args);return controller;}});
    w.eval(nativeSource);
  }else{
    controller=w.mountModelBrowser(host,{transport:{list:async()=>({models:[{id:'one'},{id:'two'}]}),read:id=>{
      reads.push(id);if(!pendingRead)return Promise.resolve(model(id));const job=deferred();pending.set(id,job);return job.promise;
    }}});
  }
  return {w,host,reads,loads,messages,pending,get controller(){return controller;},get created(){return created;},get imports(){return imports;},
    resolveModule:()=>module.resolve({NowModelViewer:Viewer}),
    dimensions:()=>host.querySelector('[data-model-dimensions]').click(),
    hide:value=>{hidden=value;w.document.dispatchEvent(new w.Event('visibilitychange'));},
    route:(hash,event)=>{w.history.replaceState(null,'',hash);if(event)w.dispatchEvent(new w.Event(event));else controller.syncRoute();},
    hostActive:value=>w.chrome.webview.dispatchEvent(new w.MessageEvent('message',{data:{type:'host-visibility',active:value}})),
    close:()=>{controller?.dispose();dom.window.close();}};
}

for(const mode of ['document','dimensions']){
  const h=fixture({pendingRead:true});
  try{
    h.controller.setActive(true);await flush();
    mode==='document'?h.hide(true):h.dimensions();h.pending.get('one').resolve(model('one'));await flush();
    check(h.created===0&&h.imports===0,'A pending read cannot create or import a renderer after '+mode+' hides the stage.');
    mode==='document'?h.hide(false):h.dimensions();await flush();
    check(h.created===1&&h.controller.getDiagnostics().renderer.active,'Resuming '+mode+' creates the deferred renderer once.');
  }finally{h.close();}
}
for(const mode of ['document','dimensions']){
  const h=fixture({pendingModule:true});
  try{
    h.controller.setActive(true);await flush();
    check(h.imports===1,'The renderer import begins only after a model is available.');
    mode==='document'?h.hide(true):h.dimensions();h.resolveModule();await flush();
    check(h.created===0,'A pending import rechecks '+mode+' visibility before creating a renderer.');
    mode==='document'?h.hide(false):h.dimensions();await flush();
    check(h.created===1&&h.controller.getDiagnostics().renderer.active,'Resuming after the module arrives creates one renderer.');
  }finally{h.close();}
}
{
  const h=fixture({pendingRead:true,pendingModule:true});
  try{
    h.controller.setActive(true);await flush();h.pending.get('one').resolve(model('one'));await flush();
    h.route('#view=models&model=two');await flush();h.pending.get('two').resolve(model('two'));await flush();h.resolveModule();await flush();
    check(h.created===1&&h.loads.join(',')==='Fixture two','A superseded import never creates or loads the old model.');
    h.controller.setActive(false);
    check(!h.controller.getDiagnostics().model&&!h.controller.getDiagnostics().renderer,'Leaving Models releases the stored scene and viewer.');
  }finally{h.close();}
}
{
  const h=fixture();
  try{
    h.controller.setActive(true);await flush();h.route('#view=models&model=one&preset=plan');
    check(h.controller.getDiagnostics().renderer.view==='plan'&&h.host.querySelector('select[aria-label="Model view"]').value==='plan',
      'A same-model Plan address updates both the selected view and renderer.');
    h.route('#view=models&model=one&preset=end');
    check(h.controller.getDiagnostics().renderer.view==='end'&&h.reads.length===1,'A named preset address applies without rereading the same model.');
    h.route('#view=models&model=one');
    check(h.controller.getDiagnostics().renderer.view==='overview','Removing a preset returns to the default 3D view.');
    h.route('#view=models&model=one&preset=absent');
    check(h.controller.getDiagnostics().renderer.view==='overview','An unknown preset uses the default view.');
    for (const preset of ['@front','@side']) {
      h.route('#view=models&model=one&preset='+preset);
      check(h.controller.getDiagnostics().renderer.view===preset,'The standard camera angle is available for every scene.');
    }
    h.host.querySelector('[data-model-reset]').click();
    check(h.controller.getDiagnostics().renderer.view==='overview'&&h.reads.length===1,'Reset restores the overview without reloading the model.');
    h.dimensions();h.route('#view=models&model=one&preset=plan');await flush();
    check(!h.host.querySelector('.now-model-stage').hidden&&h.controller.getDiagnostics().renderer.view==='plan',
      'A changed preset address leaves Dimensions and reopens the requested view.');
    h.route('#view=now&model=two&preset=end');
    check(h.reads.length===1&&h.controller.getDiagnostics().renderer.view==='plan','An outgoing route cannot activate another model before the host deactivates Models.');
  }finally{h.close();}
}
{
  const h=fixture({native:true});
  try{
    await flush();h.route('#view=models&model=two&preset=plan','hashchange');await flush();
    check(h.reads.length===0&&h.created===0,'Native hash navigation keeps a hidden host inactive.');
    h.hostActive(true);await flush();
    check(h.reads.join(',')==='two'&&h.controller.getDiagnostics().renderer.view==='plan','A visible native host opens the current model and preset address.');
    h.route('#view=models&model=two&preset=end','hashchange');await flush();
    check(h.reads.length===1&&h.controller.getDiagnostics().renderer.view==='end','Native hashchange applies a same-model preset without another read.');
    h.route('#view=models&model=two&preset=plan','popstate');await flush();
    check(h.controller.getDiagnostics().renderer.view==='plan','Native history navigation restores a same-model preset.');
    h.hostActive(false);h.route('#view=models&model=one','hashchange');await flush();
    check(h.reads.length===1&&!h.controller.getDiagnostics().renderer,'Native route changes cannot recreate a renderer while the host is hidden.');
    h.hostActive(true);await flush();
    check(h.reads.join(',')==='two,one'&&h.controller.getDiagnostics().renderer.view==='overview','Restoring the native host reads and displays the latest route.');
    check(h.messages.every(message=>/^models_[a-f0-9]{32}_\d+$/.test(message.requestId)),'Native replies are scoped to a per-document request prefix.');
  }finally{h.close();}
}
console.log(`${checks} model route and pending lifecycle checks passed.`);
