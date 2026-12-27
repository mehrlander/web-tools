#!/usr/bin/env node
// Publish a data-only scene package for Now's local Models view.
import {createHash} from 'node:crypto';
import {lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rmdir, unlink} from 'node:fs/promises';
import {isAbsolute, join, parse, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {dataDirectory, phoneAddress} from './now-file.mjs';

export const maximumSceneBytes=8*1024*1024;
export const validModelId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(value)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(value);
const usage='Usage: node desktop/now-model.mjs <scene.json> --id <model-id> --name <display-name> [--description <text>] [--state <data-folder>]';
const requireValue=condition=>{if(!condition)throw new Error('Invalid model data.');};
const object=(value,max=48)=>{requireValue(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length<=max);return value;};
const text=(value,max)=>{requireValue(typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/\p{Cc}/u.test(value));return value;};
const number=value=>{requireValue(typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1_000_000);return value;};
const integer=value=>{requireValue(Number.isInteger(value));return value;};
const array=(value,max,min=0)=>{requireValue(Array.isArray(value)&&value.length>=min&&value.length<=max);return value;};
const vector=value=>array(value,3,3).map(number);
const matrix=value=>array(value,3,3).map(vector);
const copyText=(source,target,key,max)=>{if(source[key]!=null)target[key]=text(source[key],max);};

// Unknown fields never leave the publisher. In particular, model data cannot
// carry executable pages, source-photo URLs, textures or external resources.
export function sanitizeScene(input){
  object(input);requireValue(input.schema_version===1&&input.units==='feet');
  const vertices=array(input.vertices,100_000,3).map(vector),ids=new Set();let triangles=0;
  const indices=(value,min=3,max=64)=>array(value,max,min).map(i=>{integer(i);requireValue(i>=0&&i<vertices.length);return i;});
  const faces=array(input.faces,100_000,1).map((face,index)=>{
    object(face,12);const points=indices(face.indices);requireValue(new Set(points).size>=3);triangles+=points.length-2;requireValue(triangles<=250_000);
    const color=text(face.color,7);requireValue(/^#[a-fA-F0-9]{6}$/.test(color));const id=face.id==null?'face-'+index:text(face.id,96);requireValue(!ids.has(id));ids.add(id);
    const clean={indices:points,color,id};copyText(face,clean,'group',64);copyText(face,clean,'label',256);copyText(face,clean,'confidence',64);return clean;
  });
  const output={schema_version:1,units:'feet',vertices,faces};
  for(const key of ['revision','status','coordinate_system'])copyText(input,output,key,512);
  if(input.parameters!=null){object(input.parameters,64);output.parameters={};for(const [key,value]of Object.entries(input.parameters)){requireValue(/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key));Object.defineProperty(output.parameters,key,{value:number(value),enumerable:true});}}
  if(input.edges!=null)output.edges=array(input.edges,250_000).map(edge=>{object(edge,8);const clean={indices:indices(edge.indices,2,2)};copyText(edge,clean,'group',64);copyText(edge,clean,'label',256);return clean;});
  if(input.dimensions!=null)output.dimensions=array(input.dimensions,64).map(row=>{object(row,12);const clean={label:text(row.label,120)};if(row.value_ft!=null)clean.value_ft=number(row.value_ft);for(const [key,max]of [['value_text',80],['status',64],['basis',512]])copyText(row,clean,key,max);requireValue('value_ft'in clean||'value_text'in clean);return clean;});
  if(input.limitations!=null)output.limitations=array(input.limitations,32).map(value=>text(value,1024));
  if(input.presets!=null){const presetIds=new Set();output.presets=array(input.presets,16).map(preset=>{object(preset,12);const id=text(preset.id,64);requireValue(validModelId(id)&&!['overview','plan'].includes(id)&&!presetIds.has(id));presetIds.add(id);const clean={id,label:text(preset.label,120),position:vector(preset.position),target:vector(preset.target)};requireValue(clean.position.some((value,index)=>Math.abs(value-clean.target[index])>1e-6));if(preset.fov!=null){const fov=number(preset.fov);requireValue(fov>=15&&fov<=100);clean.fov=fov;}for(const key of ['cutaway','furniture','ceiling','adjacent'])if(preset[key]!=null){requireValue(typeof preset[key]==='boolean');clean[key]=preset[key];}return clean;});}
  if(input.cameras!=null)output.cameras=array(input.cameras,16).map(camera=>{object(camera,32);const clean={id:text(camera.id,64),K:matrix(camera.K),R:matrix(camera.R),t:vector(camera.t)};copyText(camera,clean,'label',120);for(const key of ['image_width','image_height']){const value=integer(camera[key]);requireValue(value>=1&&value<=16384);clean[key]=value;}return clean;});
  return {scene:output,metrics:{vertices:vertices.length,faces:faces.length,triangles}};
}

async function regularDirectory(path,create=false){
  const requested=resolve(path),root=parse(requested).root;
  const components=requested.slice(root.length).split(sep).filter(Boolean),paths=[root];
  for(const component of components)paths.push(join(paths.at(-1),component));
  for(const current of paths){
    let info;try{info=await lstat(current);}catch(error){if(error.code!=='ENOENT'||!create||current!==requested)throw error;await mkdir(current);info=await lstat(current);}
    if(info.isSymbolicLink()||!info.isDirectory())throw new Error('Model folder paths cannot contain symbolic links or junctions.');
  }
  // realpath also expands legitimate Windows 8.3 names. Check link metadata
  // rather than treating every spelling change as a redirected directory.
  return realpath(requested);
}
async function safePackage(path){
  await regularDirectory(path);
  const names=await readdir(path);if(names.length!==2||!names.includes('scene.json')||!names.includes('manifest.json'))throw new Error('Existing model package contains other files; select another model ID.');
  for(const name of names){const item=await lstat(join(path,name));if(!item.isFile()||item.isSymbolicLink())throw new Error('Model package files must be regular files.');}
}
async function writeNew(path,bytes){const file=await open(path,'wx');try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}}
async function removePackage(path,models){
  const actual=await realpath(path),inside=relative(models,actual);
  if(!inside||isAbsolute(inside)||inside.startsWith('..'+sep)||inside==='..')throw new Error('Model cleanup escaped its directory.');
  await regularDirectory(path);
  for(const name of ['manifest.json','scene.json']){try{await unlink(join(path,name));}catch(error){if(error.code!=='ENOENT')throw error;}}
  await rmdir(path);
}
async function readSource(source){
  const before=await lstat(source);if(!before.isFile()||before.isSymbolicLink()||before.size>maximumSceneBytes)throw new Error('Select a regular scene JSON file of at most 8 MiB.');
  const file=await open(source,'r');try{
    const stat=await file.stat();if(!stat.isFile()||stat.size!==before.size||stat.ino!==before.ino||stat.size>maximumSceneBytes)throw new Error('The source changed while publishing.');
    const bytes=Buffer.alloc(stat.size);let offset=0;while(offset<bytes.length){const read=await file.read(bytes,offset,bytes.length-offset,offset);if(!read.bytesRead)throw new Error('The source changed while publishing.');offset+=read.bytesRead;}
    const after=await file.stat();if(after.size!==stat.size||after.mtimeMs!==stat.mtimeMs)throw new Error('The source changed while publishing.');
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }finally{await file.close();}
}

export async function publishModel(source,{id,name,description,state=dataDirectory()}={}){
  if(!validModelId(id))throw new Error('Give a lowercase model ID using letters, numbers and hyphens (at most 64 characters).');
  text(name,120);if(description!=null)text(description,512);
  state=await regularDirectory(resolve(state));
  const settings=JSON.parse(await readFile(join(state,'companion-access.json'),'utf8')),url=phoneAddress(settings.PhoneUrl);
  const {scene,metrics}=sanitizeScene(await readSource(resolve(source))),bytes=Buffer.from(JSON.stringify(scene)+'\n');
  if(bytes.length>maximumSceneBytes)throw new Error('The sanitized model exceeds 8 MiB.');
  const outputs=await regularDirectory(join(state,'outputs'),true),models=await regularDirectory(join(outputs,'models'),true);
  const target=join(models,id),stage=await mkdtemp(join(models,'.publish-'));
  let backup=null,published=false;
  try{
    await regularDirectory(stage);
    const manifest={schemaVersion:1,id,name,updatedAt:new Date().toISOString(),scene:'scene.json',sceneSha256:createHash('sha256').update(bytes).digest('hex')};
    if(description!=null)manifest.description=description;
    await writeNew(join(stage,'scene.json'),bytes);await writeNew(join(stage,'manifest.json'),JSON.stringify(manifest)+'\n');
    try{await lstat(target);await safePackage(target);backup=await mkdtemp(join(models,'.previous-'));await rmdir(backup);await rename(target,backup);}catch(error){if(error.code!=='ENOENT')throw error;}
    await rename(stage,target);published=true;
    if(backup){await removePackage(backup,models);backup=null;}
    url.hash=new URLSearchParams({view:'models',model:id}).toString();
    return {url:url.href,id,name,bytes:bytes.length,...metrics};
  }catch(error){
    if(!published&&backup){try{await lstat(target);}catch(missing){if(missing.code==='ENOENT'){await rename(backup,target);backup=null;}}}
    throw error;
  }finally{
    if(!published){try{await removePackage(stage,models);}catch(error){if(error.code!=='ENOENT')throw error;}}
  }
}

async function main(args){
  let source;const options={};
  for(let i=0;i<args.length;i++){
    const arg=args[i];if(arg==='--help'||arg==='-h'){console.log(usage);return;}
    if(['--id','--name','--description','--state'].includes(arg)){const value=args[++i];if(!value||value.startsWith('--'))throw new Error(arg+' needs a value');options[arg.slice(2)]=value;}
    else if(arg.startsWith('--'))throw new Error('Unknown option '+arg);else if(source)throw new Error('Select one scene JSON file');else source=arg;
  }
  if(!source||!options.id||!options.name)throw new Error(usage);
  const result=await publishModel(source,options);console.log(result.url);console.error(`now-model: saved ${result.name} (${result.bytes.toLocaleString()} bytes, ${result.triangles.toLocaleString()} triangles)`);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(error=>{console.error('now-model: '+error.message);process.exitCode=1;});
