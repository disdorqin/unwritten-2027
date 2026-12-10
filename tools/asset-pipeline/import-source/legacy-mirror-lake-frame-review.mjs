/** Correct the source-local sculpture-island collision frame without
 * mutating its frozen V or the previous legacy registry. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createMirrorLakeSculptureIsland} from '../../voxel-tavern/town-blockout/mirror-lake-sculpture-island.ts';
import {createTerrainGrid} from '../../voxel-tavern/town-blockout/terrain.ts';
import {isMirrorLakeIce} from '../../../src/shared/mirror-lake.ts';
const root='assets-source/world-v4/legacy/',file='mirror-lake-core.chunk.json';
const sha=b=>createHash('sha256').update(b).digest('hex'),read=p=>JSON.parse(readFileSync(p,'utf8'));
// The historical review froze the Windows text bytes, not binary GLBs.
const frozenTextSha=p=>sha(readFileSync(p,'utf8').replace(/\r?\n/g,'\r\n'));
const original=read(root+file),chunk=structuredClone(original),asset=chunk.assets[0],instance=chunk.instances[0],raw=read(root+asset.collision.uri);
const sourceHash=frozenTextSha(asset.source.path),v=readFileSync(root+asset.visual.lods[0].uri),vHash=sha(v),oldSidecarHash=frozenTextSha(root+asset.collision.uri);
assert.equal(sourceHash,'c9c51d298ef608a5dc06b9076e06e793a23489b139e99c4b69af2b530b58dfd5');
assert.equal(vHash,'f8c3460f56e2cfd0e090896c45e095054b41cd6f23d44eb2205348fa0dc48e37');
assert.equal(oldSidecarHash,'f419df0d91faea2a0ef567502366ca654ce33a172c788ea78d41058b78705bc3');
assert.equal(raw.schemaVersion,1);
const grid=createTerrainGrid();
let iceSamples=0;const source=createMirrorLakeSculptureIsland((e,n)=>{iceSamples++;return isMirrorLakeIce(e,n)?grid.heightAt(e,n):undefined});
assert.ok(source,'original strict ice precondition');
try{
 const g=source.group;assert.deepEqual(g.position.toArray(),[50,10,-207]);
 assert.deepEqual(g.userData.floors,raw.floors);assert.deepEqual(g.userData.colliders,raw.colliders);
 const jsonLength=v.readUInt32LE(12),doc=JSON.parse(v.subarray(20,20+jsonLength)),bin=28+jsonLength;
 const [center,origin,mesh]=doc.nodes;
 assert.deepEqual(center.matrix.slice(12,15),[-instance.transform.position[0],-instance.transform.position[2],instance.transform.position[1]]);
 assert.deepEqual(origin.matrix.slice(12,15),g.position.toArray());
 const attributes=mesh.extensions.EXT_mesh_gpu_instancing.attributes;
 const data=(id)=>{const a=doc.accessors[id],b=doc.bufferViews[a.bufferView],stride=({VEC3:3,VEC4:4})[a.type];assert.equal(a.componentType,5126);assert.equal(b.byteStride??stride*4,stride*4);return Array.from({length:a.count},(_,i)=>Array.from({length:stride},(_,k)=>v.readFloatLE(bin+(b.byteOffset??0)+(a.byteOffset??0)+(i*stride+k)*4)))};
 const positions=data(attributes.TRANSLATION),rotations=data(attributes.ROTATION),scales=data(attributes.SCALE);
 assert.equal(positions.length,360);assert.equal(scales.length,360);assert.ok(rotations.every(r=>r.join(',')==='0,0,0,1'));
 const boxes=positions.map((p,i)=>({min:p.map((x,k)=>x-scales[i][k]/2),max:p.map((x,k)=>x+scales[i][k]/2)}));
 let maxError=0;
 for(const b of [...raw.floors,...raw.colliders]){
  const error=Math.min(...boxes.map(c=>Math.max(...['min','max'].flatMap(k=>b[k].map((x,i)=>Math.abs(x-c[k][i]))))));
  assert.ok(error<.000002,'source box not in original GLB');maxError=Math.max(maxError,error);
 }
 const world=b=>({min:[b.min[0]+50,207-b.max[2],b.min[1]+10],max:[b.max[0]+50,207-b.min[2],b.max[1]+10]});
 const sidecar={schemaVersion:2,assetId:asset.assetId,source:asset.source.path,frame:{space:'world',axes:'ENH'},floors:raw.floors.map(world),colliders:raw.colliders.map(world)};
 const sidecarUri='runtime/c-mirror-lake-frame-r2.collision.json',sidecarBytes=JSON.stringify(sidecar)+'\n';
 asset.collision={...asset.collision,uri:sidecarUri};asset.revision=vHash.slice(0,16)+'-frame-r2';
 const result={schemaVersion:1,candidateOnly:true,mountAllowed:false,authority:'none',sourceHash,vHash,oldSidecarHash,oldChunkHash:frozenTextSha(root+file),sidecarUri,sidecarSha256:sha(sidecarBytes),iceSamples,visualInstances:positions.length,floors:raw.floors.length,blockers:raw.colliders.length,maxError,originalOriginENH:[50,207,10],compiledOriginENH:instance.transform.position,chunk,sidecar};
 console.log(JSON.stringify(result));
}finally{source.dispose();grid.dispose?.()}
