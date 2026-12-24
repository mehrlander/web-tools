(() => {
  'use strict';
  let active=false,controller,starting;
  const request=async(path,{signal}={})=>{const response=await fetch(path,{signal,cache:'no-store',credentials:'same-origin'});if(!response.ok)throw Object.assign(new Error('Local model request failed'),{status:response.status});return response.json()};
  async function mount(){if(!starting)starting=import('./model-browser.js').then(({mountModelBrowser})=>{controller=mountModelBrowser(document.getElementById('models'),{transport:{list:options=>request('/api/v1/models',options),read:(id,options)=>request('/api/v1/models/'+encodeURIComponent(id),options)}});controller.setActive(active);return controller}).catch(()=>{starting=null;document.getElementById('models').textContent='Models unavailable'});return starting}
  window.NowModels={setActive(value){active=!!value;if(controller)controller.setActive(active);else if(active)mount()},connection(){if(active)document.getElementById('connection').textContent='Local models'},refresh(){controller?.refresh()},getDiagnostics(){return controller?.getDiagnostics()||{active,loading:!!starting}}};
  window.addEventListener('hashchange',()=>{if(active)controller?.syncRoute()});
})();
