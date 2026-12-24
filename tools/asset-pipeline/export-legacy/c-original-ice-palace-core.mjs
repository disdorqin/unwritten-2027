// Exact original castle core from the shipped 3.6 builder. The old r2
// forecourt and slide remain separate, unmodified owners; no mesh-derived
// collision or invented floor. Original custom crown/Fresnel shaders are not
// encoded in glTF; authored geometry and colour/material data are retained.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {Box3,Vector3} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {buildIceCastle} from '../../voxel-tavern/town-blockout/landmark-ice-castle.ts';
import {readWalkGeometry} from '../../voxel-tavern/town-blockout/landmark-kit.ts';
import {icePalaceOriginENH,icePalaceRiteWorldFoot} from '../../../src/shared/ice-palace-rites.ts';
if(!globalThis.FileReader)globalThis.FileReader=class{result=null;onloadend=null;onerror=null;readAsArrayBuffer(b){b.arrayBuffer().then(a=>{this.result=a;this.onloadend?.();},e=>this.onerror?.(e));}};
const sha=b=>createHash('sha256').update(b).digest('hex'),json=v=>Buffer.from(JSON.stringify(v,null,2)+'\n');
const root='public/models/world-v4/legacy/original-ice-palace-core-r1/',uri='/models/world-v4/legacy/original-ice-palace-core-r1/';
const assetId='uw.town.original-ice-palace-core-r1.asset',chunkId='original-ice-palace-core-r1',instanceId=chunkId+'.instance';
const [E,N,H]=icePalaceOriginENH;
const convert=([x,y,z])=>[x+E,N-z,y+H],box=b=>({min:convert([b.min[0],b.min[1],b.max[2]]),max:convert([b.max[0],b.max[1],b.min[2]])});
const palace=buildIceCastle({includeForecourt:false,includeSlide:false});
const source=readWalkGeometry(palace),floors=source.floors.map(box),colliders=source.colliders.map(box);
assert(floors.length>20&&colliders.length>30);
for(const rite of ['harvest','lever','solstice']){
 const p=icePalaceRiteWorldFoot(rite);
 assert(floors.some(b=>p.east>=b.min[0]&&p.east<=b.max[0]&&p.north>=b.min[1]&&p.north<=b.max[1]&&Math.abs(p.height-b.max[2])<.001),rite+' original floor absent');
}
const surfaces=source.ramps.map((r,i)=>{
 const [x0,y0,z0]=r.min,[x1,y1,z1]=r.max;assert(r.axis==='x'||r.axis==='z');
 const low=r.ascending===1?y0:y1,high=r.ascending===1?y1:y0;
 const points=r.axis==='z'?[[x0,low,z0],[x1,low,z0],[x1,high,z1],[x0,high,z1]]:[[x0,low,z0],[x0,low,z1],[x1,high,z1],[x1,high,z0]];
 return {id:'original-palace-ramp-'+i,vertices:points.map(convert),triangles:[[0,1,2],[0,2,3]]};
});
const bounds0=new Box3().setFromObject(palace),visualBounds=box({min:bounds0.min.toArray(),max:bounds0.max.toArray()});
const doors=Object.fromEntries(Object.entries(palace.userData.palaceDoorBounds).map(([k,b])=>[k,box(b)]));
for(const b of [...floors,...colliders,...Object.values(doors)]){for(let i=0;i<3;i++){visualBounds.min[i]=Math.min(visualBounds.min[i],b.min[i]);visualBounds.max[i]=Math.max(visualBounds.max[i],b.max[i]);}}
const named=[];palace.traverse(n=>{if(n.isMesh){assert(!n.isSkinnedMesh&&!n.isInstancedMesh);named.push(n.name||'unnamed');}n.userData={};});
const bytes=Buffer.from(await new GLTFExporter().parseAsync(palace,{binary:true,onlyVisible:false,trs:true}));
assert.equal(bytes.subarray(0,4).toString(),'glTF');
const collision=json({schemaVersion:2,assetId,source:'tools/voxel-tavern/town-blockout/landmark-ice-castle.ts',frame:{space:'world',axes:'ENH'},floors,colliders:[...colliders,...Object.values(doors)],surfaces});
const dynamicCollision=json({schemaVersion:2,assetId,source:'tools/voxel-tavern/town-blockout/landmark-ice-castle.ts',frame:{space:'world',axes:'ENH'},floors,colliders,surfaces});
const pin=(name,b)=>({uri:uri+name,bytes:b.length,sha256:sha(b)});
const manifest={schemaVersion:1,assetId,chunkId,instanceId,origin:[...icePalaceOriginENH],bounds:visualBounds,visual:pin('core.glb',bytes),support:pin('core-collision.json',collision),dynamicSupport:pin('core-collision-dynamic.json',dynamicCollision),floors:floors.length,blockers:colliders.length+Object.keys(doors).length,staticBlockers:colliders.length,ramps:surfaces.length,doors,namedMeshes:named,scope:'original 3.6 core only; existing forecourt and slide remain separate; custom render shaders are not baked; puzzle authority remains separate'};
mkdirSync(root,{recursive:true});
for(const [path,data] of [[root+'core.glb',bytes],[root+'core-collision.json',collision],[root+'core-collision-dynamic.json',dynamicCollision],['src/shared/original-ice-palace-core-pin.json',json(manifest)]]){
 if(process.argv.includes('--check'))assert.deepEqual(readFileSync(path),data,'exact source export diff '+path);else writeFileSync(path,data);
}
console.log(JSON.stringify({assetId,visual:manifest.visual,support:manifest.support,floors:floors.length,blockers:manifest.blockers,ramps:surfaces.length,meshes:named.length,bounds:visualBounds}));
