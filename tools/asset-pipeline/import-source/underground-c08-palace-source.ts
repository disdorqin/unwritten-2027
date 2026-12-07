/** Original palace side wall exact instances, detached scene; no authority. */
import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
import {Matrix4,Vector3,Mesh,InstancedMesh} from 'three';
import {createTownC2R30DeepBridge} from '../../voxel-tavern/town-blockout/town-c2-r30-deep-bridge.ts';
import {r30DeepFrames} from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
const ref='053d5b81f6c99351cfb000e0696b443a1f879343',sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex');
const paths=['tools/voxel-tavern/town-blockout/town-c2-r30-palace-shell.ts','tools/voxel-tavern/town-blockout/town-c2-r30-deep-bridge.ts','tools/voxel-tavern/town-blockout/goal-a-palace-masonry.ts','tools/voxel-tavern/town-blockout/underground-palace-dressing.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]);assert.equal(b.toString().replace(/\r\n/g,'\n'),fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));return {path:p,sha256:sha(b)}});
const bridge=createTownC2R30DeepBridge({readVaultOpen:()=>false}),scene=bridge.mountLayer('minus190',r30DeepFrames.minus190)!;assert(scene);
type P=[number,number,number];type B={min:P,max:P};
const cut:B={min:[13.9,85.3,-2.4],max:[18.6,88.7,1.1]},region:B={min:[13,84,-2.65],max:[18.6,90,1.2]},overlap=(a:B,b:B)=>a.min.every((x,i)=>x<b.max[i]-1e-5&&a.max[i]>b.min[i]+1e-5);
const selected:any[]=[],records:any[]=[],floors:any[]=[],unmatched:any[]=[];
try{scene.group.updateMatrixWorld(true);const m=new Matrix4(),t=new Matrix4(),v=new Vector3();let meshIndex=0;
scene.group.traverseVisible(o=>{if(!(o as Mesh).isMesh)return;const mesh=o as Mesh,mi=meshIndex++,pos=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index;if(!pos)return;
for(let i=0;i<((mesh as InstancedMesh).isInstancedMesh?(mesh as InstancedMesh).count:1);i++){
if((mesh as InstancedMesh).isInstancedMesh){(mesh as InstancedMesh).getMatrixAt(i,t);m.multiplyMatrices(mesh.matrixWorld,t);}else m.copy(mesh.matrixWorld);
if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox!.clone().applyMatrix4(m),bounds:B={min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]};if(!overlap(bounds,region))continue;
const isFloor=mesh.name==='palace-masonry'&&Math.abs(bounds.max[2]+2.4)<1e-5,hit=overlap(bounds,cut);if(!hit&&!isFloor)continue;
const pts:P[]=[];for(let k=0;k<pos.count;k++){v.fromBufferAttribute(pos,k).applyMatrix4(m);pts.push([v.x,-v.z,v.y]);}
const tris=[];for(let k=0;k<(idx?.count??pos.count);k+=3)tris.push([0,1,2].map(j=>pts[idx?idx.getX(k+j):k+j]));
const exact=pts.every(p=>p.every((x,j)=>Math.abs(x-bounds.min[j])<1e-5||Math.abs(x-bounds.max[j])<1e-5))&&tris.length===12;
const id=mesh.name+'/'+i,rec={meshName:mesh.name,meshIndex:mi,instanceId:i,matrix:m.toArray(),bounds,sourceId:id,triangleCount:tris.length,triangleSha256:sha(Buffer.from(JSON.stringify(tris))),exactCuboid:exact};
if(isFloor){assert(exact);floors.push(rec);continue;}
const w=bounds.max[0]-bounds.min[0],d=bounds.max[1]-bounds.min[1],h=bounds.max[2]-bounds.min[2];
const wall=mesh.name==='palace-masonry'&&exact&&Math.abs(w-.48)<1e-5&&Math.abs(d-1)<1e-5&&Math.abs(h-16)<1e-5;
const trim=mesh.name==='palace-masonry'&&exact&&Math.abs(w-.09)<1e-5&&Math.abs(d-1)<1e-5&&Math.abs(h-.16)<1e-5;
const relief=['u11-blue','u11-gold','u11-aged'].includes(mesh.name)&&exact&&Math.abs(w-.18)<1e-5&&Math.abs(d-.62)<1e-5&&Math.abs(h-.31)<1e-5&&Math.abs((bounds.min[0]+bounds.max[0])/2-14.52)<1e-5;
if(wall||trim||relief){selected.push({id,bounds,material:relief?(mesh.name==='u11-gold'?'gold':'shade'):trim?'stone':'shade',solid:wall,matches:1});records.push(rec);}else unmatched.push(rec);
}});
assert.equal(unmatched.length,0,JSON.stringify(unmatched));assert(selected.length>0&&floors.length>0);
console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceOld:ref,sources,groups:[{id:'palace',cut,region,selected,records,retainedFloors:floors,unmatched}],vaultClosed:!scene.navigationSocket?.(),scope:'actual old full palace static scene; no source mutation or guardian/puzzle authority'}));
}finally{bridge.dispose();}
