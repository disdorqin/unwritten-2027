import test from 'node:test';
import assert from 'node:assert/strict';
import { Vec, UV, Quaternion as Q, vec3, reframe, canonicalPosition, canonicalVelocity, createRenderOrigin, maintainOrigin, toRenderSpace } from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import { createSystem,SITES, SYSTEM, DOCK, siteWorld,worldToSite,siteRegion, starMap, getSite,siteFrame,exteriorSnapshot,systemModel } from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import { DT,newFlight,launch,stepFlight,planRoute,guidance,reached,capture,disembark,walk,board,waypointRelative } from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type { Flight,SurfaceProvider } from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
test('D19 host epoch and immutable system identity',()=>{
 const g=createSystem(),h=12345678;
 const a=newFlight('interceptor',h),b=newFlight('escort',h);
 assert.equal(a.tick,b.tick);assert.throws(()=>newFlight('escort',NaN));
 const x=launch(g,a,permit),y=launch(g,b,permit);
 assert.deepEqual(x.body.position,y.body.position);assert.deepEqual(x.body.velocity,y.body.velocity);
 assert.ok(Object.isFrozen(systemModel(g)));assert.ok(Object.isFrozen(systemModel(g).sites[0]!.entry));
});
test('12 distinct frames preserve exact old and candidate ENH; shared exterior and origin',()=>{
 const g=createSystem();
 assert.equal(SITES.length,12);
 assert.equal(new Set(SITES.map(s=>s.id)).size,12);
 for(const t of [0,723.5,92342]){
   for(const s of SITES){
     for(const p of [s.entry,s.return]){
       const u=siteWorld(g,s.id,p,t),b=worldToSite(g,s.id,u,t);
       assert.ok(Math.hypot(...b.map((x,i)=>x-p[i]!))<.002,s.id);
       const o=createRenderOrigin(u),m=UV.translate(u,vec3(5000,2,-8000));
       const next=maintainOrigin(o,m);
       assert.ok(Vec.length(toRenderSpace(next,m))<1500);
       assert.ok(siteRegion(g,s.id,t,7));
     }
   }
   const view=exteriorSnapshot(g,g.pose(DOCK,t).position,t);
   assert.equal(view.bodies.length,3);
   assert.equal(starMap(g,t).length,3);
 }
});
test('reframe preserves motion and orientation, manual six-DOF and mobile denied',()=>{
 const g=createSystem(),s=newFlight('interceptor');
 assert.throws(()=>launch(g,s,{...permit,device:'mobile'}));
 const a=launch(g,s,permit),b=reframe(g,a.body,siteFrame(SITES[0]!.id),0);
 assert.ok(Vec.length(UV.difference(canonicalPosition(g,a.body,0),canonicalPosition(g,b,0)))<.002);
 assert.ok(Vec.distance(canonicalVelocity(g,a.body,0),canonicalVelocity(g,b,0))<.002);
 const c=stepFlight(g,a,{translation:vec3(.4,.3,.2),rotation:vec3(.4,.3,.2),throttle:.8});
 assert.ok(c.fuel<a.fuel);
 assert.notDeepEqual(c.body.orientation,a.body.orientation);
 assert.ok(Vec.distance(c.body.velocity,a.body.velocity)>0);
 assert.throws(()=>stepFlight(g,a,{translation:vec3(NaN,0,0),rotation:Vec.ZERO,throttle:0}));
 assert.throws(()=>capture(g,a,'candidate-x01',permit));
});
function transit(g:ReturnType<typeof createSystem>,s:Flight,id:string){
 let total=0;
 for(const w of planRoute(g,s,id)){
   let k=0;
   for(;k<30000&&!reached(g,s,w);k++){
     s=stepFlight(g,s,guidance(g,s,w));
     if(s.phase==='failed')throw Error('collision on '+id+' '+JSON.stringify({w,p:s.body.position,t:s.tick}));
   }
   assert.ok(k<30000,'waypoint timeout '+id+' '+JSON.stringify({w,body:s.body,goal:waypointRelative(g,s,w),fuel:s.fuel}));
   total+=k;
 }
 return {s,total};
}
for (const id of ['candidate-x01','candidate-x03','candidate-x05']) test('integrated PC roundtrip '+id,()=>{
 const g=createSystem(),site=getSite(id);
 // Narrow deterministic support fixture at the proven flat pad only. Not a terrain generator.
 const surface:SurfaceProvider={sample:(id,e,n)=>id===site.id&&Math.abs(e-64)<=.5&&Math.abs(n-64)<=.5?{height:site.entry[2],clear:true,revision:'D6-pad-test-fixture'}:null,walk:()=>true};
 let s=launch(g,newFlight('interceptor'),permit);
 const out=transit(g,s,site.id); s=out.s;
 assert.throws(()=>capture(g,s,site.id,permit));
 s=capture(g,s,site.id,permit,surface);
 assert.equal(s.phase,'landed');
 s=disembark(s,permit,surface);
 s=walk(s,[64.25,64,site.entry[2]],surface);
 assert.throws(()=>walk(s,[80,64,site.entry[2]],surface));
 s=walk(s,site.entry,surface);s=board(s,permit);
 s=launch(g,s,permit);
 const back=transit(g,s,'dock');s=capture(g,back.s,'dock',permit);
 assert.equal(s.phase,'docked'); assert.ok(s.fuel>0);
 console.log('DF3 roundtrip ticks',out.total,back.total,'fuel',s.fuel);
});
