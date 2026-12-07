(() => {
  'use strict';
  const bridge=window.chrome?.webview,pending=new Map(),requestPrefix='models_'+crypto.randomUUID().replaceAll('-','')+'_';let controller,starting,visible=false,hostActive=false,nextRequest=0;
  const el=id=>document.getElementById(id);
  function request(action,id='',{signal}={}){
    return new Promise((resolve,reject)=>{
      if(!bridge){reject(new Error('Local model host unavailable'));return}
      const requestId=requestPrefix+(++nextRequest),abort=()=>finish(new DOMException('Request cancelled','AbortError'));
      const timer=setTimeout(()=>finish(new Error('Local model host unavailable')),15000);
      function finish(error,value){clearTimeout(timer);signal?.removeEventListener('abort',abort);pending.delete(requestId);if(error)reject(error);else resolve(value)}
      pending.set(requestId,{finish});if(signal?.aborted){abort();return}signal?.addEventListener('abort',abort,{once:true});bridge.postMessage({action,id,requestId});
    });
  }
  async function mount(){if(!starting)starting=import('./model-browser.js').then(({mountModelBrowser})=>{controller=mountModelBrowser(el('native-model-browser'),{transport:{list:options=>request('models-list','',options),read:(id,options)=>request('models-read',id,options)}});controller.setActive(visible&&hostActive);return controller}).catch(()=>{starting=null;el('native-model-browser').textContent='Models unavailable'});return starting}
  function show(value,{route=true}={}){visible=!!value;el('now-dashboard').hidden=visible;el('native-models').hidden=!visible;if(controller)controller.setActive(visible&&hostActive);else if(visible)mount();if(route){const hash=visible?'#view=models':'#view=now';if(location.hash!==hash)history.pushState(null,'',hash)}}
  document.addEventListener('click',event=>{if(event.target.closest('[data-native-models]')){hostActive=true;show(true)}if(event.target.closest('[data-native-now]'))show(false)});
  bridge?.addEventListener('message',event=>{const message=event.data;if(message?.type==='model-result'&&typeof message.requestId==='string'){const job=pending.get(message.requestId);if(job)job.finish(message.status===200?null:Object.assign(new Error('Local model request failed'),{status:message.status}),message.data)}else if(message?.type==='host-visibility'){hostActive=message.active===true;controller?.setActive(visible&&hostActive)}});
  const syncRoute=()=>{show(new URLSearchParams(location.hash.slice(1)).get('view')==='models',{route:false});if(visible&&hostActive)controller?.syncRoute()};
  window.addEventListener('popstate',syncRoute);window.addEventListener('hashchange',syncRoute);
  window.NowNativeModels={show,getDiagnostics:()=>controller?.getDiagnostics()||{active:visible&&hostActive}};
  if(new URLSearchParams(location.hash.slice(1)).get('view')==='models')show(true,{route:false});
})();
