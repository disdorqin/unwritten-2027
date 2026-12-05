/** Same original authored Three station scene and licensed art bytes,
 * never a fixture cube or alternative station. CPU-only bounds proof. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {Box3,Vector3,Mesh,InstancedMesh} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createGoalBWeiyangScene} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-scene';
import {loadWeiyangArtKit} from '../../../tools/voxel-tavern/town-blockout/goal-b-weiyang-art-kit';
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(x:Buffer)=>createHash('sha256').update(x).digest('hex');
function geometryGLB(bytes:Buffer){
 assert.equal(bytes.readUInt32LE(0),0x46546c67);const len=bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString('utf8',20,20+len));
 const strip=(v:any)=>{if(v&&typeof v==='object')for(const k of Object.keys(v))if(/texture$/i.test(k))delete v[k];else strip(v[k]);};
 for(const m of doc.materials??[])strip(m);delete doc.textures;delete doc.images;delete doc.samplers;
 const raw=Buffer.from(JSON.stringify(doc)),padded=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(padded);
 const rest=bytes.subarray(20+len),h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(20+padded.length+rest.length,8);h.writeUInt32LE(padded.length,12);h.writeUInt32LE(0x4e4f534a,16);
 return Buffer.concat([h,padded,rest]);
}
test('real legacy main ring plus D10 envelope keep original exact berth column clear',async()=>{
 const p=read(B+'d19-station-transit-envelope-receipt.json'),h=read(B+'d19-stowed-hull-corridors-receipt.json').rows.find((r:any)=>r.role==='expedition'&&r.site==='candidate-x01');
 const gltf=new GLTFLoader(),hashes:Record<string,string>={};
 const bytes=(url:string,encoded=false)=>{assert(url.startsWith('/models/')&&!url.includes('..'));const b=fs.readFileSync('public'+url);hashes[url]=sha(b);return geometryGLB(encoded?Buffer.from(b.toString('utf8'),'base64'):b);};
 const loader={loadAsync:(url:string)=>gltf.parseAsync(Uint8Array.from(bytes(url)).buffer,'')} as unknown as GLTFLoader;
 const art=await loadWeiyangArtKit(undefined,gltf,async url=>bytes(url,true).toString('base64'));
 const scene=await createGoalBWeiyangScene({loader,artKit:art});
 try{
  scene.group.updateMatrixWorld(true);const b=new Box3(),hit:string[]=[];let count=0,instances=0;
  const base=p.berthENH,lo=h.boundsLocalENH[0].map((x:number,i:number)=>x+base[i]),hi=h.boundsLocalENH[1].map((x:number,i:number)=>x+base[i]+(i===2?p.fixedColumnHeightM:0));
  const column=new Box3(new Vector3(lo[0],lo[2],-hi[1]),new Vector3(hi[0],hi[2],-lo[1]));
  scene.group.traverse(o=>{const m=o as Mesh;if(!m.isMesh)return;count++;let q:Box3;
   if((m as InstancedMesh).isInstancedMesh){const i=m as InstancedMesh;i.computeBoundingBox();q=i.boundingBox!.clone().applyMatrix4(i.matrixWorld);instances+=i.count;}
   else {m.geometry.computeBoundingBox();q=m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);}
   assert(!q.isEmpty()&&[...q.min.toArray(),...q.max.toArray()].every(Number.isFinite),m.name);
   b.union(q);if(q.intersectsBox(column))hit.push(m.name);
  });
  assert.equal(hit.length,0,JSON.stringify(hit));
  const min=[b.min.x,-b.max.z,b.min.y],max=[b.max.x,-b.min.z,b.max.y],center=p.stationCenterENH;
  const radius=Math.max(...[min[0],max[0]].flatMap(e=>[min[1],max[1]].flatMap(n=>[min[2],max[2]].map(h=>Math.hypot(e-center[0],n-center[1],h-center[2])))));
  assert(radius<=p.actualStationOuterRadiusM);
  console.log('D19_LEGACY_STATION '+JSON.stringify({legacyBoundsENH:{min,max},legacyOuterRadiusM:radius,legacyMeshes:count,legacyInstancedOccurrences:instances,legacyAssetHashes:hashes,legacyColumnHits:hit,combinedOuterRadiusM:p.actualStationOuterRadiusM,columnHeightM:p.fixedColumnHeightM,candidateOnly:true,mountAllowed:false,scope:'actual original authored station including loaded licensed geometry; bounding volumes include all traversed mesh instances; no visual/production host changes'}));
 }finally{scene.dispose();art.dispose();}
});
