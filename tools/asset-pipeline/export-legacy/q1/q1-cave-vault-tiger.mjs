import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGeometryHost } from './q1-run-geometry-host.mjs';
import { glbDocument } from './q1-resource-closure.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const read=path=>readFileSync(resolve(root,path));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const textHash=path=>hash(read(path).toString('utf8').replaceAll('\r\n','\n'));
const kit='assets-source/goal-world/underground/kenney-modular-cave-kit/';
const layerFiles=['template-detail.glb','template-wall-detail-a.glb','Textures/colormap.png'];
const resources=new Map(layerFiles.map(file=>['http://q1.invalid/'+kit+file,
  {contentType:file.endsWith('.glb')?'model/gltf-binary':'image/png',body:read(kit+file)}]));
const {assets,...record}=await runGeometryHost(resolve(root,'tools/asset-pipeline/export-legacy/q1/q1-cave-vault-tiger-host.mjs'),'caveVaultTiger',resources);
const out='public/models/world-v4/legacy/q1/builders/';
const source='tools/voxel-tavern/town-blockout/';
const sourceFiles=['underground-cave-detail-set.ts','goal-a-cave-detail-host.ts','goal-a-cave-detail-loader.ts',
  'goal-a-cave-wall-sites.ts','town-c2-r30-palace-shell.ts','town-c-r30-vault-interior.ts','mirror-lake-tiger-cue.ts','mirror-lake-sculpture-island.ts'];
const report={schemaVersion:1,candidateOnly:true,mountAllowed:false,scope:'Isolated original host; vault.open was toggled offline to sample both native views. Server retains the door, inventory and movement authority.',
  licenses:{original:{id:'project-original',path:'LICENSE',sha256LF:textHash('LICENSE')},
    cave:{id:'CC0-1.0',author:'Kenney',path:kit+'License.txt',sha256LF:textHash(kit+'License.txt')}},
  inputs:layerFiles.map(file=>({path:kit+file,bytes:read(kit+file).length,sha256:hash(read(kit+file))})),
  sources:sourceFiles.map(name=>({path:source+name,sha256LF:textHash(source+name)})),
  ...record,assets:{}};
const pending=[];
for(const [id,{data,...proof}] of Object.entries(assets)) {
  const bytes=Buffer.from(data,'base64'),doc=glbDocument(bytes);
  const images=doc.images??[];
  assert(images.every(i=>Number.isInteger(i.bufferView)&&!i.uri) && doc.buffers.every(b=>!b.uri));
  const file=out+id+'.glb',cave=id.startsWith('cave-wall-relief-');
  if(cave || id.includes('vault'))assert(images.length>0);
  if(id.startsWith('mirror-'))assert.equal(images.length,0);
  report.assets[id]={file,sha256:hash(bytes),bytes:bytes.length,embeddedImages:images.length,lod:0,
    licenses:cave?['original','cave']:['original'],...proof};
  pending.push({file,bytes});
}
for(const p of report.cave.placements)assert(report.assets[p.prototype],p.prototype);
mkdirSync(resolve(root,out),{recursive:true});
for(const {file,bytes} of pending)writeFileSync(resolve(root,file),bytes);
writeFileSync(resolve(root,'assets-source/world-v4/legacy/q1/q1-cave-vault-tiger.json'),JSON.stringify(report,null,2)+'\n');
console.log('Cave layers: '+report.cave.status.mountedLayers.join(', ')+'; '+report.cave.placements.length+' native placements; '+Object.keys(report.assets).length+' unique GLBs');

