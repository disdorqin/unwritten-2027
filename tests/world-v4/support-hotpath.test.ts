import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {SupportIndex,type SupportCollider,type SupportSurfaceProvider} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import type {CompiledRegistry} from '../../src/client/engine/world/domain-loader';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';

const root=resolve('assets-source/world-v4/legacy');
function actualTown(){
 const r=JSON.parse(readFileSync(resolve(root,'runtime/c-legacy-budget-r1.registry.json'),'utf8')) as CompiledRegistry;
 const support=new SupportIndex(),original=new Map<string,SupportCollider>();
 for(const c of r.chunks.filter(c=>['town-core','town-street','town-landmark'].includes(c.chunkId)))for(const i of c.instances){
  const a=r.sharedAssets![i.assetId]!;
  const raw=JSON.parse(readFileSync(resolve(root,a.collision.uri),'utf8'));
  const parsed=parseCollisionSidecar(raw,a.assetId);
  const s=toSupportColliders(parsed,i.instanceId,i.transform,{domainId:c.domainId,roomId:i.roomId??c.roomId,layerId:i.layerId??c.layerId});
  assert.equal(s.truncated,false);
  for(const b of [...s.floors,...s.blockers]){support.insert(b);original.set(b.canonicalId,b)}
  for(const p of s.surfaces)support.registerSurface(p);
 }
 return {support,original};
}

test('real original town collider counts and 42m route remain unchanged with O(1) diagnostics',()=>{
 const {support,original}=actualTown();
 assert.equal(support.size,36341);
 const previous=()=>{let walkableColliders=0;for(const c of original.values())if(c.walkable)walkableColliders++;return walkableColliders};
 const expected=previous();assert.equal(support.diagnostics.walkableColliders,expected);
 // Same exact original scan and same actual registered source; no synthetic
 // model or simulated FPS. Report the isolated diagnostic operation only.
 const iterations=2000;
 const timing=(fn:()=>number)=>{let sum=0;const start=performance.now();for(let i=0;i<iterations;i++)sum+=fn();return {ms:performance.now()-start,sum}};
 for(let i=0;i<20;i++){previous();void support.diagnostics}
 const old:number[]=[],next:number[]=[];
 for(let k=0;k<3;k++){const a=timing(previous),b=timing(()=>support.diagnostics.walkableColliders);assert.equal(a.sum,b.sum);old.push(a.ms);next.push(b.ms)}
 const median=(xs:number[])=>xs.sort((a,b)=>a-b)[1]!;
 console.log('C_SUPPORT_DIAGNOSTIC '+JSON.stringify({colliders:support.size,walkable:expected,iterations,baselineMs:old,optimizedMs:next,speedup:median(old)/median(next)}));
 const sim=new LocalWalkSim({east:159,north:220.9,height:16},support);sim.setDomainId('town');
 const points=[[159,225.6],[159,226.65],[165.65,226.65],[165.65,235.3],[165.65,226.65],[159,226.65],[159,225.6],[159,220.9]],heights=[16.9,16.9,16.9,21.4,16.9,16.9,16.9,16];
 let frames=0,metres=0;
 for(let j=0;j<points.length;j++){
  const [e,n]=points[j];for(let k=0;k<2000;k++){
   const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
   const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
   const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
   assert.equal(sim.blockedCount,0);
  }
  assert.ok(Math.hypot(sim.pose.east-e,sim.pose.north-n)<.005);assert.equal(sim.pose.height,heights[j]);assert.equal(sim.pose.grounded,true);
 }
 assert.equal(support.bodyBlocked({east:160.8,north:225.5,standH:16.9,radius:.27,domainId:'town'}),true);
 console.log('C_SUPPORT_REAL_ROUTE '+JSON.stringify({frames,metres,blocked:sim.blockedCount,final:sim.pose}));
 for(const c of original.values())support.remove(c.id);
 assert.equal(support.diagnostics.walkableColliders,0);assert.equal(support.size,0);
});

test('overlapping gates reuse one exact source query without weakening closure',()=>{
 const s=new SupportIndex(),bounds={west:0,east:10,south:0,north:10,bottomH:0,topH:10};
 const floor={id:'floor',canonicalId:'floor',domainId:'town',chunkId:'chunk-1',footprint:bounds,topH:2,bottomH:1.8,walkable:true};
 s.insert(floor);
 for(let i=0;i<100;i++)s.setTraversalGate({id:'domain-loader:chunk-'+i,domainId:'town',...bounds});
 s.setTraversalGate({id:'independent-owner',domainId:'town',...bounds});
 const query=s.query.bind(s);let calls=0;s.query=(q)=>{calls++;return query(q)};
 const q={east:5,north:5,radius:.27,standH:2,domainId:'town'};
 assert.deepEqual(s.bodyBlockingTraversalGates(q).map(g=>g.id),['domain-loader:chunk-1','independent-owner']);assert.equal(calls,1);
 s.remove('floor');calls=0;assert.equal(s.bodyBlockingTraversalGates(q).length,101);assert.equal(calls,1);
 s.clearTraversalGates();calls=0;assert.deepEqual(s.bodyBlockingTraversalGates(q),[]);assert.equal(calls,0);
});

test('exact replacement lease preserves source namespace, dynamic updates and unrelated floors',()=>{
 const s=new SupportIndex(),footprint={west:0,east:2,south:0,north:2};
 const floor={id:'base',canonicalId:'base',sourceCanonicalId:'source:floor:1',domainId:'town',footprint,topH:2,bottomH:1,walkable:true};
 const other={...floor,id:'other',canonicalId:'other',sourceCanonicalId:'source-alt:floor:1',topH:3};
 s.insert(floor);s.insert(other);
 const p:SupportSurfaceProvider={id:'exact',domainId:'town',bounds:{...footprint,bottomH:0,topH:4},replacesSourceCanonicalIds:['source'],sample:()=>({heightH:1.5,normal:[0,0,1]})};
 const release=s.registerSurface(p);
 const q={east:1,north:1,heightH:2.1,maxDrop:2,domainId:'town'};
 assert.equal(s.query(q)?.topH,1.5);
 assert.equal(s.query({...q,heightH:3.1})?.topH,3);
 release();assert.equal(s.query(q)?.topH,2);
 s.insert({...floor,walkable:false});assert.equal(s.diagnostics.walkableColliders,1);s.remove(other.id);assert.equal(s.diagnostics.walkableColliders,0);
});
