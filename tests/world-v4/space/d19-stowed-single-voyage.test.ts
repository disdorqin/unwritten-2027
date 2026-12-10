import {assertPinned} from '../underground/pinned-file.mjs';
/** One real stowed expedition hull: orbit standoff -> X01 -> orbit
 * standoff, no virtual dock latch or gameplay authorization. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';
import {createSystem,SITES,SYSTEM,DOCK,siteFrame,enhToLocal} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import type {SystemModel} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {newFlight,stepFlight,guidance,reached,DT} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {Flight} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import {createStowedTransit,STANDOFF_M} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-transit.ts';
import {Vec,Quaternion as Q,reframe,vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('one real closed expedition assembly, X01 stowed hull transit and same orbit standoff return',()=>{
 const c=read(B+'d19-stowed-hull-corridors-receipt.json').rows.find((x:any)=>x.site==='candidate-x01'&&x.role==='expedition'),env=read(B+'d19-admitted-planet-envelope-receipt.json'),m=read(B+'d18-c17-composed-route-receipt.json'),a=read(B+'d19-approach-candidate-x01.json'),ship=read(B+'d10-stable-station-expedition.json');
 assert.equal(c.sourceDigest,a.sourceDigest);assert.equal(c.meshHash,a.meshHash);
 assert.equal(env.rows.find((x:any)=>x.site===c.site).meshHash,c.meshHash);
 let sourceFiles=0;for(const [uri,hash] of Object.entries(a.resourceHashes)){assert.equal(sha('public'+uri),hash);sourceFiles++;}
 for(const [p,h] of Object.entries(ship.near.resourceHashes)){assert(typeof h==='string');assertPinned(p,h);sourceFiles++;}
 const kit=read('assets-source/world-v4/space/d19-landing-kit/variant.json');for(const r of kit.assetDefinitions.filter((x:any)=>x.assetId.endsWith('.expedition')||x.assetId.endsWith('.ramp'))){assert.equal(sha('public'+r.uri),r.sha256);sourceFiles++;}
 let transit:ReturnType<typeof createStowedTransit>;
 const sites=SITES.filter(s=>s.kind==='candidate').map(s=>({...s,bodyFixedAnchorRadius:m.rows.find((x:any)=>x.site===s.id).bodyFixedAnchorRadius}));
 const model:SystemModel={revision:'d19-single-stowed-voyage-offline-v1',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites,physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,landingPolicy:'hull-required',segmentClear:(...x)=>transit.pointClear(...x),hullSegmentClear:x=>transit.clear(x)}};
 const g=createSystem(model);transit=createStowedTransit(g,c);
 const base=newFlight('expedition',0);
 const start={...base.body,frame:DOCK,position:vec3(0,STANDOFF_M,0),orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO};
 let s:Flight={...base,phase:'flight',body:reframe(g,start,SYSTEM,0)};
 const legs=[];
 for(const direction of ['out','return'] as const){
  const begin=s.tick;
  for(const [i,w] of transit.route(s,direction).entries()){
   let n=0;while(!reached(g,s,w)&&n++<500000){
    s=stepFlight(g,s,guidance(g,s,w));
    assert.equal(s.phase,'flight',JSON.stringify({direction,i,tick:s.tick,stats:transit.stats(),local:reframe(g,s.body,siteFrame(c.site),s.tick*DT)}));
    assert(s.fuel>0);
   }
   assert(n<500000,'waypoint timeout '+direction+' '+i);
  }
  const frame=direction==='out'?siteFrame(c.site):DOCK,local=reframe(g,s.body,frame,s.tick*DT),goal=direction==='out'?Vec.add(enhToLocal(c.rootENH),vec3(0,.1,0)):vec3(0,STANDOFF_M,0);
  const err=Vec.distance(local.position,goal);assert(err<=(direction==='out'?.02:1.0)+1e-6);
  legs.push({direction,ticks:s.tick-begin,poseErrorM:err,relativeSpeedMps:Vec.length(local.velocity),fuel:s.fuel});
 }
 const stats=transit.stats();assert.equal(stats.denied,0);assert.equal(stats.outer+stats.near,s.tick);
 const bad={...s.body,position:Vec.ZERO};assert(!transit.clear({role:s.role,tick:s.tick,start:bad,end:bad}));
 const ground=reframe(g,{...s.body,frame:siteFrame(c.site),position:enhToLocal([64,64,c.rootENH[2]-.01]),orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO},SYSTEM,s.tick*DT);
 assert(!transit.clear({role:s.role,tick:s.tick,start:ground,end:ground}));
 console.log('D19_SINGLE_STOWED '+JSON.stringify({site:c.site,role:s.role,legs,flightTicks:s.tick,stats,sourceFiles,standoffM:STANDOFF_M,actualHullRadiusM:c.boundingRadiusM,admittedGeometryConditional:true,stationBerthUnverified:true,landed:false,boarding:false,candidateOnly:true,mountAllowed:false}));
});
