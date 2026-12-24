// Exact reviewed service-side cap exclusion. This is a candidate selection,
// not an approved mount, and does not remove the separate Tremor cap.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'),read=p=>readFileSync(resolve(root,p)),hash=b=>createHash('sha256').update(b).digest('hex');
const source='assets-source/world-v4/space/weiyang-expedition-r3/weiyang-expedition-r3--1-0--6.chunk.json';
const target='assets-source/world-v4/space/d07-joint-leaves/native-service-approach-candidate.json';
const raw=read(source);assert.equal(raw.length,5202);assert.equal(hash(raw),'7f4ac94d0c05953943ac99806a50f5a91cd204406a2e512b784bfd3e5872746b');
const old=JSON.parse(raw);assert.equal(old.domainId,'candidate-weiyang-service');
const excluded=old.instances.filter(x=>x.instanceId==='r4-canonical-cap');
assert.equal(excluded.length,1);assert.equal(excluded[0].assetId,'uw.space.weiyang-expedition-r3.r4-sealed-interface-cap');
assert.deepEqual(excluded[0].transform.position,[-47.2,0,-6]);
const instances=old.instances.filter(x=>x.instanceId!=='r4-canonical-cap');
assert.deepEqual(instances.map(x=>x.instanceId),['r4-west-vestibule--6','r4-lower-approach']);
const used=new Set(instances.map(x=>x.assetId)),assets=old.assets.filter(x=>used.has(x.assetId));
assert.equal(assets.length,2);assert(assets.every(x=>x.collision?.supportRequired===true));
const statsRaw=read('assets-source/world-v4/space/weiyang-expedition-r3/asset-stats.json');assert.equal(hash(statsRaw),'cadefd3de2f43f0b9248b1e1ea01c191b6f66a902463fe74574cb480e6b63330');const stats=JSON.parse(statsRaw);
const sidePins={'uw.space.weiyang-expedition-r3.r4-lower-approach':'5cae9506a4bcc7fc0835b5ddd672daa035a5d3029c3efe37aa5d596a82684f7d','uw.space.weiyang-expedition-r3.r4-west-vestibule':'ecbcfb187b251189d54515dac13d1627e55549119261f24d44b0678e152025e8'};
const texture={uri:'/models/world-v4/d-materials-r5/space-surface.png',bytes:11537,sha256:'8a0595637cc32ec5f53663501f0e38750e3b1c585b0b38fbccb4a5e919466524'};
const textureBytes=read('public'+texture.uri);assert.equal(textureBytes.length,texture.bytes);assert.equal(hash(textureBytes),texture.sha256);
const assetPins=assets.map(a=>{
 const visual=a.visual.lods.map(v=>{
  const pin=stats[a.assetId]?.find(x=>x.uri===v.uri);assert(pin);const b=read('public'+v.uri);assert.equal(b.length,pin.bytes);assert.equal(hash(b),pin.sha256);return {...v,byteLength:pin.bytes,sha256:pin.sha256};
 });
 const side=read(a.collision.uri);assert.equal(hash(side),sidePins[a.assetId]);
 return {assetId:a.assetId,visual,textures:a.assetId.endsWith('r4-west-vestibule')?[texture]:[],sidecar:{path:a.collision.uri,bytes:side.length,sha256:hash(side)}};
});
const receipt={schemaVersion:1,candidateOnly:true,mountAllowed:false,source:{path:source,bytes:raw.length,sha256:hash(raw)},excluded:{instanceId:excluded[0].instanceId,assetId:excluded[0].assetId},assets:assetPins,selection:{...old,assets,instances},scope:'exact service lower approach V/S subset; no Tremor selection changes or mounted domain/portal grant'};
const out=Buffer.from(JSON.stringify(receipt,null,2)+'\n');if(process.argv.includes('--check'))assert.deepEqual(read(target),out);else writeFileSync(resolve(root,target),out);
console.log(JSON.stringify({source:receipt.source,excluded:receipt.excluded,assets:assetPins,sha256:hash(out),bytes:out.length}));