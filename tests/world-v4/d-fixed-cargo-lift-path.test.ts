/** Source model 5 is a local-coordinate brush car, unlike the door models.
 * Test its actual target chain in isolation, NOT a dock/passenger acceptance. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {SupportResourceRegistry} from '../../src/client/engine/physics/support-resource-registry';
type V=[number,number,number];
const root=fileURLToPath(new URL('../..',import.meta.url));
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const bytes=(p:string)=>readFileSync(resolve(root,p));
const read=(p:string)=>JSON.parse(bytes(p).toString('utf8'));
const frozenTextSha=(p:string)=>sha(Buffer.from(bytes(p).toString('utf8').replace(/\r?\n/g,'\r\n')));
test('fixed model-5 cargo car follows real local brush deck and authored target loop; boarding remains held',()=>{
 const packet=read('assets-source/world-v4/review-d6-pre/r6-provider-bsp-40-59.json');
 const a=packet.assets.find((a:any)=>a.assetId.endsWith('.model-5'));assert.ok(a);
 const motion=a.brushInput.motionRecord,source=packet.bspSharedSource;
 assert.equal(a.mountAllowed,false);assert.equal(frozenTextSha(a.source),a.sourceSha256);assert.equal(sha(bytes('public'+a.geometry.uri)),a.geometry.sha256);
 assert.equal(frozenTextSha(source.files.planes.path),source.files.planes.sha256);
 assert.equal(frozenTextSha(source.files.dynamicGeometry.path),source.files.dynamicGeometry.sha256);
 const collision=read(source.files.planes.path);
 const probeFile='assets-source/world-v4/space/usstremor-v1/spatial-v1/cargo-lift-probes.json',probe=read(probeFile);
 assert.equal(probe.sourceBspSha256,source.sourceBspSha256);assert.equal(probe.carSha256,a.geometry.sha256);
 const nodes=new Map<string,any>(motion.sourcePath.map((p:any)=>[p.id,p]));
 const waypoints:V[]=[],ids:string[]=[];let id=a.brushInput.sourceMove.target;
 while(!ids.includes(id)){const node=nodes.get(id);assert.ok(node);ids.push(id);waypoints.push(node.sourceENH);id=node.next;}
 assert.equal(id,ids[0]);assert.deepEqual(ids,probe.sourceWaypoints);assert.deepEqual(waypoints,probe.posesENH);
 const initial=motion.initialPlacementENH as V,points=[initial,...waypoints,waypoints[0]],assembly=source.outerAssemblyTransform as {translationENH:V;yawRadians:number};
 assert.deepEqual(assembly,{translationENH:[425,320,0],yawRadians:0} as {translationENH:V;yawRadians:number});
 const deck=collision.models.find((m:any)=>m.model===5).brushes.find((b:any)=>b.brush===6580);
 // Original actual halfspaces: model-local deck top = .75, width 7.5.
 assert.deepEqual(deck.planes.map((i:number)=>collision.planes[i]),[[-1,0,0,3.75],[1,0,0,3.75],[0,-1,0,3.796875],[0,1,0,3.796875],[0,0,-1,.5],[0,0,1,.75]]);
 assert.equal(probe.platformTopLocal,.75);assert.ok(probe.clearRiderOffsetsEN.length===25);
 const support=new SupportIndex(),reg=new SupportResourceRegistry(support,async()=>{throw Error('unexpected resource fetch')},0),domainId='cargo-lift-isolated';
 const query=(p:V,dx:number,dy:number)=>({east:p[0]+425+dx,north:p[1]+320+dy,heightH:p[2]+.76,maxDrop:.02,domainId});
 assert.equal(support.query(query(initial,0,0)),null);
 // Offsets here are original absolute SOURCE positions, deliberately not
 // closed-door deltas: these actual model-5 planes are car-local.
 const lease=reg.acquireSourceBspModel({assetId:a.assetId,revision:a.sourceSha256,uri:a.geometry.uri,domainId,chunkId:'cargo-lift-source',instanceId:'model-5-review',modelId:5,brushIds:a.brushInput.brushIds,supportBrushIds:[6580],assembly,closedOffsetENH:initial,openOffsetENH:waypoints[0],motionPathENH:points},{collision});
 let samples=0,poses=0,maxError=0,loopDistance=0;
 const verify=(p:V)=>{
  lease.setMotionOffsetFromAuthority(p);poses++;
  for(const [dx,dy] of probe.clearRiderOffsetsEN){
   const q=query(p,dx,dy),hit=support.query(q);assert.ok(hit);
   const error=Math.abs(hit.topH-(p[2]+.75));maxError=Math.max(error,maxError);assert.ok(error<1e-8);
   assert.equal(support.bodyBlocked({east:q.east,north:q.north,standH:hit.topH,radius:.27,bodyHeight:1.8,domainId}),false);
   assert.equal(support.query({...q,domainId:'wrong'}),null);samples++;
  }
  assert.equal(support.bodyBlocked({east:p[0]+425,north:p[1]+320,standH:p[2],radius:.27,bodyHeight:.5,domainId}),true);
 };
 try{
  verify(initial);
  for(let i=1;i<points.length;i++){
   const from=points[i-1],to=points[i],d=Math.hypot(...to.map((v,k)=>v-from[k]));
   if(i>1)loopDistance+=d;
   const n=Math.max(1,Math.ceil(d/.15));
   for(let j=1;j<=n;j++)verify(from.map((v,k)=>v+(to[k]-v)*j/n) as V);
  }
  assert.ok(Math.abs(loopDistance-probe.loopDistanceMetres)<1e-8);
  assert.throws(()=>lease.setMotionOffsetFromAuthority([1e6,0,0]),/outside authored/);
  assert.ok(support.query(query(waypoints[0],0,0)),'invalid update must retain current pose');
 }finally{assert.equal(lease.release(),true);}
 assert.equal(support.query(query(waypoints[0],0,0)),null);assert.equal(reg.activeLeaseCount,0);assert.equal(reg.cacheDiagnostics.bspSources,0);
 console.log('C_D_CARGO_PATH '+JSON.stringify({assetId:a.assetId,sourceSha256:a.sourceSha256,geometrySha256:a.geometry.sha256,probeSha256:sha(bytes(probeFile)),ids,poses,samples,maxError,loopDistance,scope:'isolated local car deck and source path only',boarding:'hold',authority:'none',mountAllowed:false}));
});
