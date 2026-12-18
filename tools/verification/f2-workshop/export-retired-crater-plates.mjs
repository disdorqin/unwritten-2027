
/** Reproduce 3.6 production's exact removal of the retired R30 terrace skins,
 * on the pinned 4.0 visual cells only. No walk/support data is rebuilt.
 * Run with node --import tsx; default verifies exact files without writes. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';
import {Matrix4,Vector3} from 'three';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {stripBR30LegacyTerraceMesh} from '../../voxel-tavern/town-blockout/town-b-r30-retire-legacy-terraces.ts';
import {buildWorkshopSplitVariants} from './encode-workshop-split.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex'),encode=o=>Buffer.from(JSON.stringify(o)+'\n');
const read=p=>readFileSync('public'+p),decode=p=>JSON.parse(read(p));
const old='/models/world-v4/legacy/original-crater-workshop-split-r1/',next=old.replace('-r1/','-r2/');
const oldManifest=read(old+'manifest.json');
assert.equal(sha(oldManifest),'09a61c93c414270f45ca5bb5de6af0dd31fb69a47a0a8a8ff8662adc8d81d4d9');
const manifest=JSON.parse(oldManifest),base=decode('/models/world-v4/legacy/c/crater-r1/registry.json');
const priorUpper=decode('/models/world-v4/legacy/original-upper-tile-r1/manifest.json');
const writes=new Map(),cells=new Map(manifest.cells.map(row=>[row.chunkId.split('/').at(-1),row]));
const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
road.group.updateMatrixWorld(true);
const legacy=road.group.getObjectByName('za36-dressing-terrace:plate'),root=road.group.getObjectByName('meteor-crater-surface');
assert(legacy?.isInstancedMesh&&legacy.count===128&&root);
const inverse=root.matrixWorld.clone().invert(),m=new Matrix4(),p=new Vector3();
const g=legacy.geometry,position=g.getAttribute('position'),idx=g.index,grouped=new Map();
const signature=ps=>ps.map(p=>p.join(',')).sort().join(';');
const quant=v=>Math.fround(Math.round(v*10000)/10000||0);
for(let instance=0;instance<legacy.count;instance++){
 legacy.getMatrixAt(instance,m);m.premultiply(legacy.matrixWorld).premultiply(inverse);
 for(let i=0;i<(idx?.count??position.count);i+=3){
  const vs=[0,1,2].map(j=>{p.fromBufferAttribute(position,idx?idx.getX(i+j):i+j).applyMatrix4(m);return [p.x,-p.z,p.y];});
  const cell=[0,1].map(a=>Math.floor(vs.reduce((s,p)=>s+p[a]/3,0)/64)).join(':');
  const map=grouped.get(cell)??new Map(),sig=signature(vs.map(ps=>ps.map(quant)));
  map.set(sig,1+(map.get(sig)??0));grouped.set(cell,map);
 }
}
assert.equal(stripBR30LegacyTerraceMesh(road.group),128);
assert.equal(road.group.getObjectByName('za36-dressing-terrace:plate'),undefined);
const exact={'0:0':370,'0:-1':381,'-1:-1':423,'-1:0':362};
assert.deepEqual(Object.fromEntries([...grouped].map(([cell,wanted])=>[cell,[...wanted.values()].reduce((a,b)=>a+b,0)])),exact);
for(const [cell,remove] of grouped){
 const original=cell==='0:-1'?priorUpper.asset:base.sharedAssets[base.chunks.find(c=>c.chunkId==='q1-crater/'+cell).assetIds[0]];
 const former=cells.get(cell)?.asset??original,previous=former.visual.lods.find(l=>l.level===0),bytes=read(previous.uri);
 assert.equal(bytes.length,previous.byteLength);assert.equal(sha(bytes),previous.sha256);
 const variants=buildWorkshopSplitVariants(bytes,remove);
 const lods=variants.map((v,level)=>{
  const uri=next+'split-'+cell.replace(':','.')+'.lod'+level+'.glb';writes.set('public'+uri,v.bytes);
  assert(v.bytes.length<=original.visual.lods.find(l=>l.level===level).byteLength,uri+' size budget');
  return {level,uri,sha256:v.sha256,byteLength:v.bytes.length};
 });
 const asset={...original,revision:sha(Buffer.from(JSON.stringify(lods))).slice(0,16),visual:{...original.visual,lods}};
 cells.set(cell,{chunkId:'original-west/q1-crater/'+cell,assetId:original.assetId,originalRevision:original.revision,asset,
  assetDigest:sha(encode(asset)),pins:lods.map(l=>({uri:l.uri,sha256:l.sha256,bytes:l.byteLength}))});
}
const current={schema:1,authority:'none',cells:[...cells.values()]};
const bytes=encode(current),uri=next+'manifest.json',pin={uri,sha256:sha(bytes),bytes:bytes.length};
writes.set('public'+uri,bytes);
const pins=current.cells.flatMap(row=>row.pins);
const ts='/** Verified workshop and retired-terrace visual replacement. No collision owner. */\n'+
 'export const craterWorkshopSplitManifest='+JSON.stringify(pin)+' as const;\n'+
 'export const craterWorkshopSplitPins='+JSON.stringify(pins,null,2)+' as const;\n';
writes.set('src/shared/original-crater-workshop-split-pins.ts',Buffer.from(ts));
for(const [p,b] of writes){
 if(process.argv.includes('--write')){mkdirSync(dirname(p),{recursive:true});if(p.startsWith('public')&&existsSync(p))assert(readFileSync(p).equals(b),p+' immutable');else writeFileSync(p,b);}
 else assert(readFileSync(p).equals(b),p+' must reproduce byte-for-byte');
}
console.log(JSON.stringify({retired:1536,cells:current.cells.length,manifest:pin,reused:pins.filter(p=>p.uri.startsWith(old)).length}));
