/** Restore old forecourt and slide to the actual castle placement. The
 * historic export was deliberately an isolated empty parent; no old core or
 * activity authority is generated here. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Group,Box3,Vector3} from 'three';
import {mountIcePalaceForecourt} from '../../voxel-tavern/town-blockout/ice-palace-forecourt.ts';
import {mountCastleIceSlide,castleIceSlideProfile} from '../../voxel-tavern/town-blockout/ice-palace-slide.ts';
import {icePalaceBuildingOrigin} from '../../../src/presence/ice-throne-site.ts';
const root='assets-source/world-v4/legacy/',file='ice-palace.chunk.json';
const sha=b=>createHash('sha256').update(b).digest('hex'),read=p=>JSON.parse(readFileSync(p,'utf8'));
// The historical review froze the Windows text bytes, not binary GLBs.
const frozenTextSha=p=>sha(readFileSync(p,'utf8').replace(/\r?\n/g,'\r\n'));
const old=read(root+file),chunk=structuredClone(old),origin=[...icePalaceBuildingOrigin];
assert.deepEqual(origin,[484,72,12]);
const [E,N,H]=origin,convert=([x,y,z])=>[x+E,N-z,y+H],toWorld=b=>({min:convert([b.min[0],b.min[1],b.max[2]]),max:convert([b.max[0],b.max[1],b.min[2]])});
const fixed=[
 ['47a295cf0e55a2ac6d7162f4cdda54ecc9dc86bcb45118308a116de095c2f60b','8791904ee328b94e4fb21d3f64626ba4b0c47a765fc656e3e0af6374dc09d08d','9d1b94444597ab903ee77606bd3fa50fa14a38dc24eb1467204cdf4548be725b',mountIcePalaceForecourt,'forecourt'],
 ['a29b6bf140641a4d4f910b467a751ba544d53ab3f7bba5d491fc33e4079a31ab','640a2647dc8391c2c21d1702fe231c623ffc2197fbeda68560d4ea61c522c1de','31697caf072ad42fc2f8f1d98379f41df45db137f1e375b2d2765d0a84667297',mountCastleIceSlide,'slide']
];
const sidecars=[],rows=[];
for(let i=0;i<fixed.length;i++){
 const [sourceHash,vHash,oldSidecarHash,mount,kind]=fixed[i],a=chunk.assets[i],p=chunk.instances.find(x=>x.assetId===a.assetId);
 assert.equal(frozenTextSha(a.source.path),sourceHash);
 const v=readFileSync(root+a.visual.lods[0].uri);assert.equal(sha(v),vHash);
 const oldS=readFileSync(root+a.collision.uri);assert.equal(frozenTextSha(root+a.collision.uri),oldSidecarHash);
 const raw=JSON.parse(oldS),owner=new Group();mount(owner);
 try{
  owner.updateMatrixWorld(true);const source=owner.userData;
  assert.deepEqual(source.floors,raw.floors);assert.deepEqual(source.colliders,raw.colliders);
  const box=new Box3().setFromObject(owner),center=box.getCenter(new Vector3()).toArray(),size=box.getSize(new Vector3()).toArray();
  assert.ok(center.every((x,j)=>Math.abs(x-[p.transform.position[0],p.transform.position[2],-p.transform.position[1]][j])<1e-5));
  const doc=JSON.parse(v.subarray(20,20+v.readUInt32LE(12)));assert.ok(doc.nodes[0].matrix.slice(12,15).every((x,j)=>Math.abs(x+center[j])<1e-5));
  p.transform.position=p.transform.position.map((x,j)=>x+origin[j]);
  const surfaces=(source.ramps??[]).map((r,j)=>{
   assert.equal(r.axis,'z');assert.equal(r.ascending,-1);
   const [x0,y0,z0]=r.min,[x1,y1,z1]=r.max;
   assert.ok(z1>z0&&y1>y0);
   return {id:'authored-slide-ramp-'+j,vertices:[[x0,y1,z0],[x1,y1,z0],[x1,y0,z1],[x0,y0,z1]].map(convert),triangles:[[0,1,2],[0,2,3]]};
  });
  const sidecar={schemaVersion:2,assetId:a.assetId,source:a.source.path,frame:{space:'world',axes:'ENH'},floors:raw.floors.map(toWorld),colliders:raw.colliders.map(toWorld),...(surfaces.length?{surfaces}:{})};
  const uri='runtime/c-ice-palace-'+kind+'-r2.collision.json',sidecarSha256=sha(JSON.stringify(sidecar)+'\n');
  a.collision={...a.collision,uri};a.revision=vHash.slice(0,16)+'-frame-r2';
  sidecars.push({uri,sidecar});rows.push({assetId:a.assetId,kind,sourceHash,vHash,oldSidecarHash,sidecarUri:uri,sidecarSha256,floors:raw.floors.length,blockers:raw.colliders.length,ramps:surfaces.length,compiledPosition:p.transform.position,sourceBoundsSize:size});
 }finally{owner.traverse(n=>{n.geometry?.dispose();if(n.material)for(const m of Array.isArray(n.material)?n.material:[n.material])m.dispose();if(n.isInstancedMesh)n.dispose()})}
}
chunk.bounds={min:old.bounds.min.map((x,j)=>x+origin[j]),max:old.bounds.max.map((x,j)=>x+origin[j])};
assert.equal(rows[1].ramps,8);
const track=castleIceSlideProfile.map(([z,y])=>convert([-21.6,y,z]));
console.log(JSON.stringify({schemaVersion:1,candidateOnly:true,mountAllowed:false,authority:'none',oldChunkHash:frozenTextSha(root+file),origin,track,rows,chunk,sidecars}));
