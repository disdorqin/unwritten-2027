import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {originalTourStationSupport} from '../../../src/presence/policy/original-tour-station-support.ts';
const world=process.env.F1_ORIGINAL_ROOT||process.cwd(),base=world+'/assets-source/world-v4/legacy/';
const data=JSON.parse(readFileSync('assets-source/world-v4/legacy/q1/railway/station-origin/original-station.json','utf8'));
const id=data.assetId,raw=readFileSync(base+'glb/'+id+'.glb');
assert.equal(createHash('sha256').update(raw).digest('hex'),data.glbSha256);
const {GLTFLoader}=await import(world+'/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
const {Raycaster,Vector3}=await import(world+'/node_modules/three/build/three.module.js');
const {SupportIndex}=await import(world+'/src/client/engine/physics/support.ts');
const {parseCollisionSidecar,toSupportColliders}=await import(world+'/src/client/engine/physics/collision-sidecar.ts');
const gltf=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
const s=toSupportColliders(parseCollisionSidecar(data.collision,id),data.instanceId,data.correctedTransform,{domainId:'town'}),index=new SupportIndex();
assert(!s.truncated);for(const body of [...s.floors,...s.blockers])index.insert(body);
const stand=originalTourStationSupport(index,()=>true,{radius:.27,height:1.8});
const points=[[473.5,224],[475.75,224],[471.25,224],[473.5,226.25],[473.5,221.75]],h=19.18;
const hasRenderedFloor=(e:number,n:number)=>new Raycaster(new Vector3(e,h+.135,-n),new Vector3(0,-1,0),0,.27).intersectObject(gltf.scene,true).some((x:any)=>Math.abs(x.point.y-h)<.006);
function place(p:number[]){gltf.scene.position.set(p[0],p[2],-p[1]);gltf.scene.updateMatrixWorld(true);}
place(data.previousTransform.position);assert(points.every(([e,n])=>!hasRenderedFloor(e,n)));
place(data.correctedTransform.position);for(const [e,n] of points){assert(hasRenderedFloor(e,n),'missing actual rendered station floor');assert(stand(e,n,h),'native deck or clearance missing');}
assert(!stand(477.6,224,h),'real rail gap between decks should not become floor');
console.log('unchanged original coaster GLB: old put 0/5 at station; restored original plot 5/5 visibly supported and capsule-clear; actual inter-deck rail gap stays unsupported');
