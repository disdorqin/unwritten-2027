import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createSystem,COMPACT_MODEL,DOCK,SYSTEM,siteFrame,bodyFrame} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {FrameGraph,frameId,ROOT_FRAME,REST_POSE,Vec,Quaternion as Q,vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import {newFlight,launch,stepFlight,guidance,DT} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
test('D19 bounded exact-time cache, all mutation and explicit invalidation paths',()=>{
 const g=new FrameGraph(),id=frameId('counter'),child=frameId('child');let calls=0,offset=0;
 const define=()=>g.define({id,parent:ROOT_FRAME,kind:'body',anchor:{kind:'dynamic',evaluate:t=>({...REST_POSE,position:vec3(++calls*0+t+offset,0,0)})}});
 define();g.define({id:child,parent:id,kind:'surface',anchor:{kind:'dynamic',evaluate:()=>REST_POSE}});
 const a=g.pose(child,1),b=g.pose(child,2),c=g.pose(child,3);
 assert.equal(g.pose(child,1),a);assert.equal(g.pose(child,2),b);assert.equal(g.pose(child,3),c);assert.equal(calls,3);
 g.pose(child,4);assert.equal(calls,4);g.pose(child,1);assert.equal(calls,5);
 offset=10;g.invalidate();assert.notDeepEqual(g.pose(child,1),a);assert.equal(calls,6);
 define();g.pose(child,1);assert.equal(calls,7);g.remove(child);assert.throws(()=>g.pose(child,1));g.pose(id,1);assert.equal(calls,8);
 const u=g.pose(id,1),v=g.pose(id,1+Number.EPSILON);assert.notEqual(u,v);
});
test('D19 current/next cache preserves 6DoF flight bit-exactly, fewer real orbital evaluations',()=>{
 const N=6000,permit={device:'pc',scope:'offline-candidate',allow:true} as const;
 const run=(old:boolean)=>{
  const g=createSystem();let evaluations=0,last:number|undefined;
  // Wrap the original pure evaluators without replacing any algorithm.
  for(const id of g.ids()){const f=g.get(id);if(f.anchor.kind==='dynamic'){const fn=f.anchor.evaluate;g.define({...f,anchor:{kind:'dynamic',evaluate:t=>{evaluations++;return fn(t);}}});}}
  const pose=g.pose.bind(g);if(old)g.pose=(id,t)=>{if(t!==last){g.invalidate();last=t;}return pose(id,t);};
  let s=launch(g,newFlight('expedition'),permit);evaluations=0;
  const w={frame:DOCK,point:vec3(0,2500,0),orientation:Q.IDENTITY,radius:1,speed:60,capture:false};
  const start=performance.now();let failed=0;
  for(let i=0;i<N;i++){s=stepFlight(g,s,guidance(g,s,w));if(s.phase==='failed'){failed++;throw Error('unexpected impact');}}
  return {s,ms:performance.now()-start,evaluations,failed};
 };
 run(true);run(false);
 const rows=[];for(let i=0;i<3;i++){const a=run(i%2===0),b=run(i%2!==0),old=i%2===0?a:b,next=i%2===0?b:a;assert.deepEqual(next.s,old.s);assert(next.evaluations<old.evaluations*.7);rows.push({oldMs:old.ms,newMs:next.ms,oldEvaluations:old.evaluations,newEvaluations:next.evaluations});}
 console.log('D19_FRAME_CACHE '+JSON.stringify({ticks:N,rows,bitExact:true,cacheTimes:3,scope:'compact actual flight/guidance/6DoF CPU only, not live host or GPU'}));
});
