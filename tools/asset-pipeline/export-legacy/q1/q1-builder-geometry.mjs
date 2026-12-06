// Bundle the isolated hosts in memory and route only the two local test documents.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { glbDocument } from './q1-resource-closure.mjs';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
const entry='tools/asset-pipeline/export-legacy/q1/q1-builder-geometry-host.mjs';
const output='public/models/world-v4/legacy/q1/builders';
const detail='assets-source/world-v4/legacy/q1/q1-builder-geometry.json';
const bundle=await build({entryPoints:[resolve(root,entry)],bundle:true,write:false,format:'esm',platform:'browser',
  target:'chrome120',logLevel:'silent'});
const opts={channel:process.env.Q1_BROWSER_CHANNEL??'chrome',headless:true};
console.log('Bundled native builders, launching Chromium');
const browser=await chromium.launch({...opts,timeout:30000});
let captures;
try {
  const page=await browser.newPage();
  const errors=[];
  page.on('console', msg=>{if(msg.text().startsWith('Q1 geometry:'))console.log(msg.text());});
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(url==='http://q1.invalid/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'});
    if(url==='http://q1.invalid/host.js')return route.fulfill({contentType:'application/javascript',body:Buffer.from(bundle.outputFiles[0].contents)});
    return route.abort();
  });
  await page.goto('http://q1.invalid/');
  console.log('Loaded isolated document');
  let deadline;
  try {
    captures=await Promise.race([page.evaluate(async()=> (await import('/host.js')).captureBuilders()),
      new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Builder export timed out')),90000);})]);
  } finally {clearTimeout(deadline);}
  assert.deepEqual(errors,[]);
} finally {await browser.close();}

const nativeDir='tools/voxel-tavern/town-blockout/';
const recipes={
  'starport-staging':{source:'starport-cooperation-staging.ts',nativeState:'initial staging, no visitors',lod:0},
  'starport-rack-empty':{source:'starport-assembly-site.ts',nativeState:{installed:[],ignited:false},lod:0},
  'starport-rack-fitted':{source:'starport-assembly-site.ts',nativeState:{installed:['snow-wing','booster','navigation-core'],ignited:true},lod:0},
  'mine-pool-wreck':{source:'town-c-r30-lift-presentation.ts',nativeState:'fixed canonical pool wreck',lod:0}
};
const hash=b=>createHash('sha256').update(b).digest('hex');
const report={schemaVersion:1,candidateOnly:true,mountAllowed:false,space:'Three XYZ metres (X=east, Y=height, Z=-north). GLB keeps native local transform. Multiply by parentMatrix once.',
  license:'project-original',collision:'Original provider only; visual variants grant no support or state.',
  assets:{}};
const pending=[];
for(const [id,recipe] of Object.entries(recipes)) {
  const {data,...proof}=captures[id];
  const bytes=Buffer.from(data,'base64');
  const gltf=glbDocument(bytes);
  assert(gltf.nodes.some(n=>n.name===proof.chain.at(-1)),id+' missing root');
  assert(proof.hasTexture && gltf.images?.length && gltf.images.every(img=>Number.isInteger(img.bufferView)&&!img.uri),
    id+' expected embedded original textures');
  assert(gltf.buffers.every(b=>!b.uri),id+' has external buffers');
  const file=output+'/'+id+'.glb';
  const source=nativeDir+recipe.source;
  report.assets[id]={...proof,nativeState:recipe.nativeState,lod:recipe.lod,source,
    sourceSha256LF:hash(readFileSync(resolve(root,source),'utf8').replaceAll('\r\n','\n')),
    file,sha256:hash(bytes),bytes:bytes.length,embeddedImages:gltf.images.length,glbMeshes:gltf.meshes.length};
  pending.push({file,bytes});
}
const fitted = glbDocument(pending.find(p=>p.file.endsWith('/starport-rack-fitted.glb')).bytes);
const empty = glbDocument(pending.find(p=>p.file.endsWith('/starport-rack-empty.glb')).bytes);
function child(doc, name) {
  const root = doc.nodes[doc.scenes[doc.scene??0].nodes[0]];
  const ids = root.children.filter(i=>doc.nodes[i].name===name);
  assert.equal(ids.length,1,'expected one rack child: '+name);
  return ids[0];
}
function color(doc,name) {
  const mesh=doc.nodes[child(doc,name)].mesh;
  const mat=doc.materials[doc.meshes[mesh].primitives[0].material];
  return mat.pbrMetallicRoughness.baseColorFactor??[1,1,1,1];
}
function lamp(name) {
  return {node:child(fitted,name),inactive:color(empty,name),active:color(fitted,name)};
}
// All partial installations can be projected from accepted state using this one fitted GLB.
report.rackStateBinding={resource:'starport-rack-fitted',stateOwner:'original starport assembly',
  parts: Object.fromEntries(recipes['starport-rack-fitted'].nativeState.installed.map(part=>[part,{
    visibleNode:child(fitted,part),socketColor:lamp(part+'-socket-state')} ])),
  ignitionColor:lamp('starport-ignition-indicator')};
mkdirSync(resolve(root,output),{recursive:true});
for(const {file,bytes} of pending)writeFileSync(resolve(root,file),bytes);
writeFileSync(resolve(root,detail),JSON.stringify(report,null,2)+'\n');
console.log(Object.entries(report.assets).map(([id,a])=>id+' '+a.bytes+' bytes, '+a.embeddedImages+' textures').join('\n'));
