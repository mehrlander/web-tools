import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp, mkdir, readFile, readdir, realpath, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, relative, resolve, sep} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {publishModel, sanitizeScene, validModelId} from '../now-model.mjs';

let checks=0;const check=(value,message)=>{assert.ok(value,message);checks++;};
const fixture=await mkdtemp(join(tmpdir(),'web-tools-model-publisher-'));
const scene={schema_version:1,units:'feet',vertices:[[0,0,0],[2,0,0],[0,-4,0]],faces:[{indices:[0,1,2],color:'#aabbcc',label:'Fixture'}],
  presets:[{id:'end',label:'End',position:[1,-1,2],target:[1,-4,1],fov:48,furniture:false}],
  cameras:[{id:'photo',K:[[1,0,0],[0,1,0],[0,0,1]],R:[[1,0,0],[0,1,0],[0,0,1]],t:[0,0,1],image_width:100,image_height:100,image_url:'https://foreign.example/photo.jpg'}],
  html:'<script>not executable</script>',resources:['https://foreign.example/texture']};
const run=promisify(execFile);
async function shortDirectory(path){
  if(process.platform!=='win32')return null;
  const script=`Add-Type -TypeDefinition @'
using System.Text;
using System.Runtime.InteropServices;
public static class NowModelShortPath {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
  public static extern uint GetShortPathNameW(string path, StringBuilder buffer, uint length);
}
'@
$buffer = New-Object System.Text.StringBuilder 32768
$length = [NowModelShortPath]::GetShortPathNameW($env:NOW_MODEL_ALIAS_PATH,$buffer,32768)
if ($length -eq 0 -or $length -ge 32768) { exit 3 }
[Console]::Write($buffer.ToString())`;
  try{
    const result=await run('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env:{...process.env,NOW_MODEL_ALIAS_PATH:path},windowsHide:true,timeout:10000,maxBuffer:65536});
    const alias=result.stdout.trim(),canonical=await realpath(path);
    return alias&&resolve(alias).toLowerCase()!==canonical.toLowerCase()?alias:null;
  }catch(error){if(error.code===3)return null;throw error;}
}
try{
  const source=join(fixture,'source.json'),state=join(fixture,'state');await mkdir(state);await writeFile(join(state,'companion-access.json'),JSON.stringify({PhoneUrl:'https://fixture.example.ts.net/'}));await writeFile(source,JSON.stringify(scene));
  const clean=sanitizeScene(scene);
  check(clean.metrics.vertices===3&&clean.metrics.triangles===1,'The publisher computes scene complexity.');
  check(!JSON.stringify(clean.scene).includes('https:')&&!('html'in clean.scene)&&!('resources'in clean.scene),'Remote and executable input fields are stripped.');
  check(clean.scene.presets[0].furniture===false,'False preset flags survive sanitization.');
  for(const fov of [15,100]){const value=structuredClone(scene);value.presets[0].fov=fov;check(sanitizeScene(value).scene.presets[0].fov===fov,'Both renderer-compatible field-of-view boundaries are accepted.');}
  for(const fov of [14.999,100.001]){const value=structuredClone(scene);value.presets[0].fov=fov;assert.throws(()=>sanitizeScene(value));checks++;}
  for(const id of ['overview','plan']){const value=structuredClone(scene);value.presets[0].id=id;assert.throws(()=>sanitizeScene(value));checks++;}
  for(const id of ['', '../room', 'Room', 'a/b', 'a'.repeat(65), 'con'])check(!validModelId(id),'Malformed and reserved model IDs are rejected.');
  for(const mutation of [
    v=>v.vertices[0][0]=Infinity,v=>v.faces[0].indices[1]=8,v=>v.faces[0].color='red',
    v=>v.presets[0].furniture='yes',v=>v.presets[0].fov=179,v=>v.units='unknown',v=>v.presets[0].target=[...v.presets[0].position]
  ]){const value=structuredClone(scene);mutation(value);assert.throws(()=>sanitizeScene(value));checks++;}
  const large=structuredClone(scene);large.vertices=Array(100001).fill([0,0,0]);assert.throws(()=>sanitizeScene(large));checks++;
  const many=structuredClone(scene);many.faces=Array(4033).fill({indices:Array.from({length:64},(_,i)=>i%3),color:'#aabbcc'});assert.throws(()=>sanitizeScene(many));checks++;
  const published=await publishModel(source,{state,id:'room',name:'Room'});
  check(published.url==='https://fixture.example.ts.net/#view=models&model=room','Published links open a dedicated Now model address.');
  const folder=join(state,'outputs','models','room'),manifest=JSON.parse(await readFile(join(folder,'manifest.json'),'utf8'));
  check(manifest.scene==='scene.json'&&manifest.id==='room'&&/^[a-f0-9]{64}$/.test(manifest.sceneSha256),'A fixed-file manifest binds scene bytes to one package.');
  check(!JSON.stringify(JSON.parse(await readFile(join(folder,'scene.json'),'utf8'))).includes('https:'),'Stored model bytes contain no remote assets.');
  await publishModel(source,{state,id:'room',name:'Updated room'});
  check(JSON.parse(await readFile(join(folder,'manifest.json'),'utf8')).name==='Updated room','An explicit model ID can be replaced.');
  check((await readdir(join(state,'outputs','models'))).join(',')==='room','Successful replacements leave no staging or backup packages.');
  const aliasRoot=await shortDirectory(fixture);
  if(aliasRoot){
    const aliasState=join(fixture,'alias-state');await mkdir(aliasState);await writeFile(join(aliasState,'companion-access.json'),JSON.stringify({PhoneUrl:'https://fixture.example.ts.net/'}));
    const cli=fileURLToPath(new URL('../now-model.mjs',import.meta.url)),stateArgument=join(aliasRoot,'alias-state');
    for(const name of ['Alias room','Updated alias room']){
      const result=await run(process.execPath,[cli,source,'--id','alias-room','--name',name,'--state',stateArgument],{windowsHide:true,timeout:10000});
      check(result.stdout.trim()==='https://fixture.example.ts.net/#view=models&model=alias-room','The real CLI accepts a legitimate Windows8.3 ancestor alias.');
    }
    const aliasModels=join(aliasState,'outputs','models');
    check(JSON.parse(await readFile(join(aliasModels,'alias-room','manifest.json'),'utf8')).name==='Updated alias room'&&(await readdir(aliasModels)).join(',')==='alias-room','Canonical-root replacement preserves paired files and cleans staging/backup folders.');
  }else console.log('Windows8.3 directory aliases are unavailable; alias-specific CLI checks skipped.');
  await writeFile(join(folder,'owner-note.txt'),'preserve');
  await assert.rejects(publishModel(source,{state,id:'room',name:'Another update'}));checks++;
  check(await readFile(join(folder,'owner-note.txt'),'utf8')==='preserve','A package with user-added files is preserved.');
  const outside=join(fixture,'outside');await mkdir(outside);
  try{
    await symlink(outside,join(state,'outputs','models','linked'),'junction');
    await assert.rejects(publishModel(source,{state,id:'linked',name:'Linked'}));checks++;
    check((await readdir(outside)).length===0,'A linked destination is never written.');
    const stateLink=join(fixture,'state-link');await symlink(state,stateLink,'junction');
    await assert.rejects(publishModel(source,{state:stateLink,id:'ancestor-room',name:'Ancestor link'}));checks++;
    const linkParent=join(fixture,'linked-parent');await symlink(fixture,linkParent,'junction');
    await assert.rejects(publishModel(source,{state:join(linkParent,'state'),id:'ancestor-room',name:'Ancestor link'}));checks++;
    const outputsState=join(fixture,'outputs-state');await mkdir(outputsState);await writeFile(join(outputsState,'companion-access.json'),JSON.stringify({PhoneUrl:'https://fixture.example.ts.net/'}));
    await symlink(outside,join(outputsState,'outputs'),'junction');
    await assert.rejects(publishModel(source,{state:outputsState,id:'room',name:'Outputs link'}));checks++;
    check((await readdir(outside)).length===0,'A junction at the outputs root is never followed or written.');
    const modelsState=join(fixture,'models-state');await mkdir(modelsState);await writeFile(join(modelsState,'companion-access.json'),JSON.stringify({PhoneUrl:'https://fixture.example.ts.net/'}));await mkdir(join(modelsState,'outputs'));
    await symlink(outside,join(modelsState,'outputs','models'),'junction');
    await assert.rejects(publishModel(source,{state:modelsState,id:'room',name:'Models link'}));checks++;
    check((await readdir(outside)).length===0,'A junction at the models root is never followed or written.');
  }catch(error){if(!['EPERM','EACCES','ENOTSUP'].includes(error.code))throw error;console.log('Junction creation unavailable in this test environment.');}
  console.log(`${checks} model publisher and schema checks passed.`);
}finally{
  const inside=relative(resolve(tmpdir()),resolve(fixture));if(!inside||inside==='..'||inside.startsWith('..'+sep))throw Error('Fixture escaped temporary directory.');
  await rm(fixture,{recursive:true,force:true});
}
