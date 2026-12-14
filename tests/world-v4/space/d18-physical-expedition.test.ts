import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createPhysicalExpedition,PHYSICAL_PLANETS } from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import type { ChosenTerrain } from '../../../tools/asset-pipeline/import-source/sky-space-core/terrain-bridge.ts';
import { newFlight,launch,stepFlight,planRoute,guidance,reached,capture,disembark,walk,board,waypointRelative,DT } from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type { Flight } from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import { starMap,siteWorld,worldToSite,getFlightSite } from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import { Vec } from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
const auditCurrent=process.env.UW_D18_PROVIDER_AUDIT==='1',root=resolve(auditCurrent?'.':process.env.UW_C_WORKTREE??'../window-c');
const prefix='tools/asset-pipeline/import-source/space-terrain-lab';
const pin='c4e5c1a45';
for(const [body,profile] of [['red','red-gravel'],['garden','floating-garden'],['silent','silent-signal']] as const) test('D18 physical 500km '+body+' launch, landing, exact support walk and dock',async()=>{
 if(auditCurrent){assert.equal(execFileSync('git',['-C',root,'status','--porcelain','--',prefix],{encoding:'utf8'}),'','audit requires committed provider bytes');
  console.log('D18_PROVIDER_AUDIT_ONLY '+JSON.stringify({reviewed:pin,actualTree:execFileSync('git',['-C',root,'rev-parse','HEAD:'+prefix],{encoding:'utf8'}).trim(),productionAdmission:false}));}
 else assert.equal(execFileSync('git',['-C',root,'diff',pin,'--',prefix],{encoding:'utf8'}),'','C terrain revision changed');
 const c=await import(pathToFileURL(resolve(root,prefix,'candidate.ts')).href) as {createTerrainLab:(scope:string,planet:string)=>Promise<ChosenTerrain>};
 const api=await c.createTerrainLab('lab-new-d18-physical-'+body,profile);
 const x=createPhysicalExpedition(body,api),g=x.graph;
 try{
  assert.equal(starMap(g,0).every(p=>p.radius===500000),true);
  assert.throws(()=>getFlightSite(g,'candidate-x01'));
  assert.throws(()=>getFlightSite(g,'alien-red-landing'));
  const p=x.site.entry;const round=worldToSite(g,x.site.id,siteWorld(g,x.site.id,p,100),100);
  assert.ok(Math.hypot(...round.map((y,i)=>y-p[i]!))<.002);
  const surface=x.surface(()=>true); // offline empty-chart obstacle fixture only
  const denied=x.surface(()=>false);
  const z=surface.sample(x.site.id,p[0],p[1])!;
  assert.ok(z&&Math.abs(z.height-p[2])<.002);
  assert.equal(denied.sample(x.site.id,p[0],p[1])?.clear,false);
  const travel=(s:Flight,dest:string)=>{
   let count=0;
   for(const [i,w] of planRoute(g,s,dest).entries()){
    let k=0;
    while(!reached(g,s,w)&&k++<500000){
     s=stepFlight(g,s,guidance(g,s,w));
     if(s.phase==='failed')throw Error('collision '+JSON.stringify({dest,i,k,tick:s.tick,pos:s.body.position,goal:waypointRelative(g,s,w),metrics:x.metrics()}));
     if(s.fuel<=0)throw Error('fuel exhausted '+dest+' waypoint '+i);
    }
    assert.ok(k<500000,'waypoint timeout '+JSON.stringify({dest,i,k,pos:s.body.position,goal:waypointRelative(g,s,w),fuel:s.fuel}));
    count+=k;
    console.log('physical leg',dest,i,k,'fuel',s.fuel);
   }
   return {s,count};
  };
  let s=launch(g,newFlight('expedition'),permit);
  const out=travel(s,x.site.id);s=out.s;
  assert.throws(()=>capture(g,s,x.site.id,permit,denied));
  s=capture(g,s,x.site.id,permit,surface);
  assert.equal(s.phase,'landed');
  s=disembark(s,permit,surface,g);
  let walkSamples=0;
  for(const [e,n] of [[66.5,64],[66.5,66.5],[64,66.5],[64,64]]){
    const start=s.foot!;const count=Math.ceil(Math.hypot(e!-start[0],n!-start[1])/.25);
    for(let k=1;k<=count;k++){
      const a=start[0]+(e!-start[0])*k/count,b=start[1]+(n!-start[1])*k/count,z=surface.sample(x.site.id,a,b)!;
      assert.ok(z?.clear,'chart support '+body+' '+a+','+b);s=walk(s,[a,b,z.height],surface);walkSamples++;
    }
  }
  s=board(s,permit,g);
  s=launch(g,s,permit);
  const back=travel(s,'dock');s=capture(g,back.s,'dock',permit);
  assert.equal(s.phase,'docked');assert.ok(s.fuel>0);
  const metrics=x.metrics();
  const up=Vec.normalize(x.ground.bodyFixed),inside=Vec.sub(x.ground.bodyFixed,up),outside=Vec.add(x.ground.bodyFixed,up);
  assert.equal(x.model.physical!.segmentClear(body,outside,inside),false);
  console.log('D18_PHYSICAL '+JSON.stringify({site:x.site,walkSamples,groundSlope:x.ground.slopeRadians,outTicks:out.count,backTicks:back.count,simSeconds:(out.count+back.count)*DT,fuel:s.fuel,metrics,negativeGroundPenetrationRejected:true,planets:PHYSICAL_PLANETS,scope:'actual C17 triangle terrain, point spacecraft, no POI/production authority'}));
 }finally{x.dispose();}
});
