/** Actual original scene source near the two blocked legacy seams.
 * Read only: no modification to canonical scene, permissions or registry. */
import assert from 'node:assert/strict';
import {Matrix4,Vector3,Box3,Mesh,InstancedMesh} from 'three';
import {createSecondMineScene} from '../../voxel-tavern/town-blockout/underground-second-mine.ts';
import {createTownC2R30DeepBridge} from '../../voxel-tavern/town-blockout/town-c2-r30-deep-bridge.ts';
import {r30DeepFrames} from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
import {warriorCityShellPieces} from '../../voxel-tavern/town-blockout/underground-warrior-city-shell.ts';
import {execFileSync} from 'node:child_process';import fs from 'node:fs';import crypto from 'node:crypto';
const sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex'),ref='053d5b81f6c99351cfb000e0696b443a1f879343';
const paths=['tools/voxel-tavern/town-blockout/underground-second-mine.ts','tools/voxel-tavern/town-blockout/town-c2-r30-enclosure.ts','tools/voxel-tavern/town-blockout/underground-warrior-city-shell.ts','tools/voxel-tavern/town-blockout/town-c2-r30-deep-bridge.ts'];
const sources=paths.map(p=>{const b=execFileSync('git',['show',ref+':'+p]);assert.equal(b.toString().replace(/\r\n/g,'\n'),fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));return {path:p,sha256:sha(b)}});
const mine=createSecondMineScene(),bridge=createTownC2R30DeepBridge({secondMine:mine}),city=bridge.mountLayer('minus165',r30DeepFrames.minus165)!;
type P=[number,number,number];type B={min:P,max:P};
const box=(e:number,n:number,h:number,w:number,d:number,t:number):B=>({min:[e-w/2,n-d/2,h-t/2],max:[e+w/2,n+d/2,h+t/2]});
const overlap=(a:B,b:B)=>a.min.every((x,i)=>x<b.max[i]-1e-6&&a.max[i]>b.min[i]+1e-6);
const near=(a:B,b:B)=>a.min.every((x,i)=>Math.abs(x-b.min[i])<1e-4&&Math.abs(a.max[i]-b.max[i])<1e-4);
const jobs=[
 {id:'river',scene:mine,cut:{min:[54.4,138.3,-.01],max:[56.5,141.7,3.5]} as B,region:{min:[52,136,-.5],max:[58,144,5]} as B,boxes:[...mine.r30Enclosure!.boxes.filter(x=>x.role==='wall').map(x=>({id:x.id,bounds:box(x.x,x.n,x.y,x.w,x.d,x.h),material:x.family,solid:true})),...Array.from({length:34},(_,i)=>113+1.5*i).flatMap(n=>[{id:'second-mine/dry-bypass/east-post/'+n,bounds:box(54.62,n,.65,.18,.18,1.3),material:'iron',solid:true},{id:'second-mine/dry-bypass/east-rail/'+n,bounds:box(54.62,n,1.15,.15,1.55,.15),material:'iron',solid:false}])]},
 {id:'city',scene:city,cut:{min:[74.8,29.5,-.01],max:[78.2,33.6,3.5]} as B,region:{min:[72,26,-.5],max:[81,34,5]} as B,boxes:warriorCityShellPieces.filter(x=>x.id.startsWith('cave-wall/1/')).map(x=>({id:x.id,bounds:box(x.e,x.n,x.y,x.w,x.d,x.h),material:x.family,solid:x.solid}))}
];
const out=[];
try{for(const job of jobs){
 const records:any[]=[],selected=job.boxes.filter(b=>overlap(b.bounds,job.cut));
 job.scene.group.updateMatrixWorld(true);
 let index=0;const m=new Matrix4(),iMat=new Matrix4(),v=new Vector3();
 job.scene.group.traverseVisible(o=>{if(!(o as Mesh).isMesh)return;const mesh=o as Mesh;const mi=index++,pos=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index;if(!pos)return;
 const count=(mesh as InstancedMesh).isInstancedMesh?(mesh as InstancedMesh).count:1;
 for(let i=0;i<count;i++){
 if((mesh as InstancedMesh).isInstancedMesh){(mesh as InstancedMesh).getMatrixAt(i,iMat);m.multiplyMatrices(mesh.matrixWorld,iMat);}else m.copy(mesh.matrixWorld);
 if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox!.clone().applyMatrix4(m);
 const bounds:B={min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]};if(!overlap(bounds,job.region))continue;
 const source=selected.find(x=>near(x.bounds,bounds));const touches=overlap(bounds,job.cut);
 if(!touches&&!source)continue;
 const pts:P[]=[];for(let k=0;k<pos.count;k++){v.fromBufferAttribute(pos,k).applyMatrix4(m);pts.push([v.x,-v.z,v.y]);}
 const triangles=[];for(let k=0;k<(idx?.count??pos.count);k+=3)triangles.push([0,1,2].map(j=>pts[idx?idx.getX(k+j):k+j]));
 const corners=pts.every(p=>p.every((x,j)=>Math.abs(x-bounds.min[j])<1e-5||Math.abs(x-bounds.max[j])<1e-5));assert(corners&&triangles.length===12,'non-cuboid source '+mesh.name);
 records.push({meshName:mesh.name,meshIndex:mi,instanceId:(mesh as InstancedMesh).isInstancedMesh?i:null,matrix:m.toArray(),bounds,sourceId:source?.id??null,triangleCount:triangles.length,triangleSha256:sha(Buffer.from(JSON.stringify(triangles))),exactCuboid:corners});
 }
 });
 out.push({id:job.id,cut:job.cut,region:job.region,selected:selected.map(x=>({...x,matches:records.filter(r=>r.sourceId===x.id).length})),records,unmatched:records.filter(r=>!r.sourceId)});
 }console.log(JSON.stringify({candidateOnly:true,mountAllowed:false,referenceOld:ref,sources,groups:out}));}finally{bridge.dispose();mine.dispose();}
