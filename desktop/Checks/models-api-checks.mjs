import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {publishModel, sanitizeScene} from '../now-model.mjs';

// Uses only an isolated state directory and an OS-selected loopback port.
// Optional environment inputs select a private copied build and a real scene.
const fixture=await mkdtemp(join(tmpdir(),'web-tools-model-api-'));
const token=randomBytes(32).toString('hex'),owner={'Tailscale-User-Login':'owner@example.test'},local={Authorization:'Bearer '+token};
const modelId='living-dining-room';
const input=process.env.WEBTOOLS_MODELS_TEST_SCENE
  ?JSON.parse(await readFile(process.env.WEBTOOLS_MODELS_TEST_SCENE,'utf8'))
  :{schema_version:1,units:'feet',vertices:[[0,0,0],[2,0,0],[2,-4,0],[0,-4,0]],faces:[{indices:[0,1,2,3],color:'#778899',group:'floor'}],
    dimensions:[{label:'Width',value_ft:2,status:'estimated'}],presets:[{id:'end',label:'Other end',position:[1,-1,2],target:[1,-4,1],fov:48}],
    html:'<script>UNTRUSTED MODEL CONTENT</script>',resources:['https://foreign.example/texture']};
const expected=sanitizeScene(input).metrics;
let child,checks=0,errors='';
const check=(condition,message)=>{assert.ok(condition,message);checks++;};
try{
  await writeFile(join(fixture,'companion-access.json'),JSON.stringify({LocalToken:token,TailscaleLogin:'owner@example.test',PhoneUrl:'https://fixture.example.ts.net/'}));
  const repositories=join(fixture,'repositories');await mkdir(repositories);
  await writeFile(join(fixture,'settings.json'),JSON.stringify({RepositoriesRoot:repositories}));
  const source=join(fixture,'source.json');await writeFile(source,JSON.stringify(input));
  const published=await publishModel(source,{id:modelId,name:'Living and dining room',state:fixture});
  const folder=join(fixture,'outputs','models',modelId),scenePath=join(folder,'scene.json'),manifestPath=join(folder,'manifest.json');
  const originalScene=await readFile(scenePath),originalManifest=await readFile(manifestPath),manifest=JSON.parse(originalManifest);
  const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));
  const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  const executable=process.env.WEBTOOLS_MODEL_CHECKS_COMPANION||fileURLToPath(new URL('../Companion/bin/Release/net8.0-windows/WebTools.Companion.dll',import.meta.url));
  child=spawn('dotnet',[executable],{env:{...process.env,WEBTOOLS_COMPANION_DATA:fixture,WEBTOOLS_COMPANION_PORT:String(port)},windowsHide:true,stdio:'pipe'});
  child.stderr.on('data',chunk=>{errors=(errors+chunk).slice(-32768);});child.stdout.on('data',()=>{});
  const request=(path,headers=local,method='GET')=>fetch(`http://127.0.0.1:${port}${path}`,{headers,method,signal:AbortSignal.timeout(5000)});
  let ready=false;const deadline=Date.now()+20000;
  while(Date.now()<deadline){
    if(child.exitCode!==null)throw Error('Fixture companion exited: '+errors);
    try{if((await request('/api/v1/models')).status===200){ready=true;break;}}catch{}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  check(ready,'The isolated fixture companion serves the Models API.');
  for(const path of ['/api/v1/models','/api/v1/models/'+modelId]){
    check((await request(path,{})).status===403,'Anonymous requests cannot read models.');
    check((await request(path,{'Tailscale-User-Login':'other@example.test'})).status===403,'Other Tailscale identities cannot read models.');
    check((await request(path,{Authorization:'Bearer invalid'})).status===403,'An invalid local bearer cannot read models.');
    check((await request(path,{...owner,Origin:'https://foreign.example'})).status===403,'Cross-origin model requests are denied.');
    check((await request(path,owner)).status===200,'The configured Tailscale owner can read models.');
    check((await request(path,local,'POST')).status===405,'Models routes do not accept mutations.');
    for(const suffix of ['?extra=1','?id=room','?id=a&id=b'])check((await request(path+suffix)).status===400,'Model routes reject query parameters.');
  }
  const listing=await request('/api/v1/models'),catalog=await listing.json();
  check(catalog.schemaVersion===1&&Number.isFinite(Date.parse(catalog.observedAt))&&catalog.models.length===1&&catalog.models[0].id===modelId,'Catalog responses have the current model and bounded public metadata.');
  check(listing.headers.get('cache-control')==='no-store'&&listing.headers.get('x-content-type-options')==='nosniff','Model responses retain private no-cache and MIME policies.');
  const response=await request('/api/v1/models/'+modelId),document=await response.json();
  check(document.schemaVersion===1&&document.model.id===modelId&&document.scene.schema_version===1&&document.scene.units==='feet','Scene responses use the model document contract.');
  check(document.metrics.vertices===expected.vertices&&document.metrics.faces===expected.faces&&document.metrics.triangles===expected.triangles&&document.metrics.bytes===published.bytes,'The API reports the published scene complexity and byte length.');
  const serialized=JSON.stringify(document);
  check(!serialized.includes('image_url')&&!serialized.includes('source_url')&&!serialized.includes('UNTRUSTED MODEL CONTENT')&&!serialized.includes('resources')&&!serialized.includes(fixture)&&!serialized.includes(token),'Model responses omit foreign assets, executable input, absolute package paths and access secrets.');
  for(const id of ['Room','a_b','con','a'.repeat(65)])check((await request('/api/v1/models/'+id)).status===400,'Malformed and reserved model IDs are rejected at the API.');
  check((await request('/api/v1/models/absent')).status===404,'An absent model returns 404.');
  await writeFile(manifestPath,JSON.stringify({...manifest,sceneSha256:'0'.repeat(64)}));
  check((await request('/api/v1/models/'+modelId)).status===409,'Manifest/scene replacement mismatches return 409.');
  await writeFile(manifestPath,originalManifest);
  check((await request('/api/v1/models/'+modelId)).status===200,'A restored matching package becomes readable again.');
  await writeFile(manifestPath,JSON.stringify({...manifest,scene:'../outside.json'}));
  check((await request('/api/v1/models/'+modelId)).status===422,'A manifest cannot select an alternate relative file.');
  check((await(await request('/api/v1/models')).json()).models.length===0,'Invalid manifests disappear from the model catalog.');
  await writeFile(manifestPath,originalManifest);
  async function replaceScene(scene){const bytes=Buffer.from(JSON.stringify(scene)+'\n');await writeFile(scenePath,bytes);await writeFile(manifestPath,JSON.stringify({...manifest,sceneSha256:createHash('sha256').update(bytes).digest('hex')}));}
  const foreignAssets=JSON.parse(originalScene);foreignAssets.html='<script>UNTRUSTED MODEL CONTENT</script>';foreignAssets.resources=['https://foreign.example/texture'];
  if(!foreignAssets.cameras?.length)foreignAssets.cameras=[{id:'photo',K:[[1,0,0],[0,1,0],[0,0,1]],R:[[1,0,0],[0,1,0],[0,0,1]],t:[0,0,1],image_width:100,image_height:100}];
  foreignAssets.cameras[0].image_url='https://foreign.example/photo.jpg';foreignAssets.cameras[0].source_url='https://foreign.example/source';
  await replaceScene(foreignAssets);const scrubbed=await request('/api/v1/models/'+modelId),scrubbedText=JSON.stringify(await scrubbed.json());
  check(scrubbed.status===200&&!scrubbedText.includes('UNTRUSTED MODEL CONTENT')&&!scrubbedText.includes('foreign.example')&&!scrubbedText.includes('image_url')&&!scrubbedText.includes('source_url'),'The API itself strips executable and foreign-asset fields from a manually changed package.');
  for(const fov of [15,100]){
    const boundary=JSON.parse(originalScene);boundary.presets=[{id:'end',label:'Other end',position:[1,-1,2],target:[1,-4,1],fov}];
    await replaceScene(boundary);check((await request('/api/v1/models/'+modelId)).status===200,'Both renderer-compatible field-of-view boundaries remain readable through the API.');
  }
  for(const [key,value]of [['fov',14.999],['fov',100.001],['id','overview'],['id','plan']]){
    const invalid=JSON.parse(originalScene);invalid.presets=[{id:'end',label:'Other end',position:[1,-1,2],target:[1,-4,1],fov:48,[key]:value}];
    await replaceScene(invalid);check((await request('/api/v1/models/'+modelId)).status===422,'Renderer-incompatible preset values are rejected by the API.');
  }
  await writeFile(scenePath,Buffer.alloc(8*1024*1024+1,32));
  check((await request('/api/v1/models/'+modelId)).status===413,'Oversized scene files are rejected before their contents are read.');
  await writeFile(scenePath,originalScene);await writeFile(manifestPath,originalManifest);
  const foreign=join(fixture,'foreign');await mkdir(foreign);await writeFile(join(foreign,'manifest.json'),JSON.stringify({...manifest,id:'linked'}));await writeFile(join(foreign,'scene.json'),originalScene);
  await symlink(foreign,join(fixture,'outputs','models','linked'),'junction');
  check((await request('/api/v1/models/linked')).status===403,'Directory junction packages are denied by the API.');
  check(!(await(await request('/api/v1/models')).json()).models.some(model=>model.id==='linked'),'Junction packages never enter the catalog.');
  check((await request('/api/v1/models/'+modelId)).status===200,'The original current model remains readable after invalid-package checks.');
  console.log(JSON.stringify({checks,status:'passed',metrics:document.metrics,privateFixture:true,port},null,2));
}finally{
  if(child){if(child.exitCode===null)child.kill();await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('close',resolve);setTimeout(resolve,10000).unref();});}
  const inside=relative(resolve(tmpdir()),resolve(fixture));
  if(!inside||isAbsolute(inside)||inside==='..'||inside.startsWith('..'+sep))throw Error('API fixture escaped the temporary directory.');
  await rm(fixture,{recursive:true,force:true});
}
