import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGeometryHost } from './q1-run-geometry-host.mjs';
import { glbDocument } from './q1-resource-closure.mjs';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const legacy='tools/voxel-tavern/town-blockout/';
const out='public/models/world-v4/legacy/q1/builders/';
const names={
  cart:['mainline-cart-body','underground-mine-cart-model.ts'],
  ore:['ore-instance-prototype','town-c-r30-mainline-cargo-art.ts'],
  fragments:['fragment-instance-prototype','town-c-r30-creature-fragments.ts'],
  glide:['surveyed-glide-target','main-summit-glide-target-visual.ts']
};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceHash=path=>hash(readFileSync(resolve(root,path),'utf8').replaceAll('\r\n','\n'));
const adapter='src/client/world-v4/legacy/q1/underground-instance-art.ts';
const captured=await runGeometryHost(resolve(root,'tools/asset-pipeline/export-legacy/q1/q1-underground-geometry-host.mjs'),'captureDynamicBuilders');
const record={schemaVersion:1,candidateOnly:true,mountAllowed:false,license:'project-original',
  repositoryLicense:{path:'LICENSE',sha256LF:sourceHash('LICENSE')}, adapter:{path:adapter,sha256LF:sourceHash(adapter)},
  use:'Original visual prototypes in native object-local Three XYZ. Parent them to the accepted cart or encounter root, then apply the instance TRS from the adapter once. Idle prototypes do not draw. Cart pose and rail-wheel travel come from the accepted U19 route; keep brakes, combat and inventory in their original owners.',
  registration:captured.glideSurvey,assets:{}};
const files=[];
for(const [id,{data,...proof}] of Object.entries(captured.assets)){
  const [name,module]=names[id];
  const bytes=Buffer.from(data,'base64'), doc=glbDocument(bytes);
  const source=legacy+module, file=out+name+'.glb';
  const images=doc.images??[];
  assert(images.every(i=>Number.isInteger(i.bufferView)&&!i.uri));
  assert(doc.buffers.every(b=>!b.uri));
  if(id==='ore'||id==='cart')assert(images.length && proof.hasTexture);
  if(id==='fragments')assert(!images.length && !proof.hasTexture);
  assert(proof.mountedSource.at(-1)===proof.chain.at(-1));
  record.assets[id]={file,sha256:hash(bytes),bytes:bytes.length,source,sourceSha256LF:sourceHash(source),
    lod:0,images:images.length,meshCount:doc.meshes.length,...proof};
  files.push({file,bytes});
}
assert(record.assets.ore && record.assets.cart && record.assets.fragments);
assert.equal(!!record.assets.glide,record.registration.mounted);
mkdirSync(resolve(root,out),{recursive:true});
for(const {file,bytes} of files)writeFileSync(resolve(root,file),bytes);
writeFileSync(resolve(root,'assets-source/world-v4/legacy/q1/q1-underground-geometry.json'),JSON.stringify(record,null,2)+'\n');
console.log(Object.keys(record.assets).join(', ')+'; surveyed glide target present: '+record.registration.mounted);
