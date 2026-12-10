import {assertPinned} from '../underground/pinned-file.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createSystem,SITES,SYSTEM,localToENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import type {SystemModel,BodyId} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {newFlight,stepFlight,guidance,reached,DT} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {Flight} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import {createHullLandingCatalog,hullLandingTarget} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-landing.ts';
import type {HullLandingStance} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-landing.ts';
import {createTerminalEnvelope,terminalHullSegmentClear,terminalHullWaypoints} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-terminal.ts';
import type {TerminalCertificate,HullMotion} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-terminal.ts';
import {Vec,Quaternion as Q,vec3,reframe} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import type {FrameGraph,Vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const B='assets-source/world-v4/review-d6-pre/',V='assets-source/world-v4/space/d19-landing-kit/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
test('24 closed real ship terminal swept envelopes, actual integrator and fail-closed policy',()=>{
 const composition=read(B+'d18-c17-composed-route-receipt.json'),seams=read(B+'d18-authored-site-seams-receipt.json'),v=read(V+'variant.json'),rows:HullLandingStance[]=[],sources=new Set<string>(),raw=new Map<string,any>();
 const files=[...v.geometryProofs,v.rotatedAlternatives['candidate-x02'].geometryProof];
 for(const file of files){
  const p=read(file),terrain=composition.rows.find((x:any)=>x.site===p.site);
  const hull=read(B+'d19-hull-'+p.site+'.json'),corridor=read(B+'d19-approach-'+p.site+'.json');
  assert.equal(hull.siteSourceDigest,terrain.sourceDigest);assert.equal(hull.siteMeshHash,terrain.meshHash);
  for(const [uri,h] of Object.entries(corridor.resourceHashes)){if(!sources.has(uri)){assert.equal(sha('public'+uri),h);sources.add(uri);}}
  for(const r of p.rows)if(r.rampCertified){
   const h=hull.rows.find((x:any)=>x.role===r.role),ship=read(B+'d10-stable-station-'+r.role+'.json');
   for(const [f,d] of Object.entries(ship.near.resourceHashes)){if(!sources.has(f)){assert(typeof d==='string');assertPinned(f,d);sources.add(f);}}
   const gear=v.assetDefinitions.find((a:any)=>a.assetId===r.gearAsset),ramp=v.assetDefinitions.find((a:any)=>a.assetId===r.rampAsset);
   for(const a of [gear,ramp])assert.equal(sha('public'+a.uri),a.sha256);
   const stance={site:p.site,role:r.role,rootENH:r.gearPlacementENH,yawRadians:r.yawRadians??0,terrainDigest:terrain.sourceDigest,terrainMeshHash:terrain.meshHash,gearSha256:r.gearSha256,rampSha256:r.rampSha256,geometryDigest:sha(file),gearSupportSha256:sha(gear.sidecar),rampSupportSha256:sha(ramp.sidecar)};
   rows.push(stance);raw.set(p.site+'/'+r.role,{...stance,minLocalENH:h.boundsLocalENH[0],maxLocalENH:h.boundsLocalENH[1],boundingRadiusM:h.boundingRadiusM,maxObstacleTopH:r.yawRadians?r.hullObstacleTopH:h.maxObstacleTopH,sourceDigest:terrain.sourceDigest});
  }
 }
 const catalog=createHullLandingCatalog(rows),sites=SITES.filter(s=>s.kind==='candidate').map(s=>({...s,bodyFixedAnchorRadius:composition.rows.find((x:any)=>x.site===s.id).bodyFixedAnchorRadius}));
 let g:FrameGraph,active:TerminalCertificate|null=null,checked=0,pointChecks=0;
 const model:SystemModel={revision:'d19-terminal-hull-offline-v1',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites,physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,landingPolicy:'hull-required',
  segmentClear:(body:BodyId,a:Vec3,b:Vec3)=>{
   pointChecks++;if(!active)return false;const e=active.envelope,site=sites.find(x=>x.id===e.site)!;
   if(body!==site.planet)return false;
   const z=seams.rows.find((x:any)=>x.candidate===e.site);
   return [a,b].every(p=>{const d=[p.x-z.rigidAnchor[0],p.y-z.rigidAnchor[1],p.z-z.rigidAnchor[2]],dot=(v:number[])=>d.reduce((s,x,i)=>s+x*v[i],0);
    return Math.hypot(dot(z.basis.east),dot(z.basis.north))<=.16&&dot(z.basis.up)>=e.rootENH[2]-.001&&dot(z.basis.up)<=e.rootENH[2]+35.01;});
  },
  hullSegmentClear:(m:HullMotion)=>{checked++;return !!active&&terminalHullSegmentClear(g,active,m);}
 }};
 g=createSystem(model);
 let total=0,denied=0;const result=[];
 for(const r of rows){
  const t=hullLandingTarget(g,catalog,r.site,r.role);
  active=createTerminalEnvelope(g,catalog,raw.get(r.site+'/'+r.role));
  const cert=active,tick=123456,base=newFlight(r.role,tick),local={...base.body,frame:t.frame,position:Vec.add(t.position,vec3(0,30,0)),orientation:t.orientation,velocity:Vec.ZERO,angularVelocity:Vec.ZERO};
  let s:Flight={...base,phase:'flight',body:reframe(g,local,SYSTEM,tick*DT)},n=0,maxDrift=0,minHeight=Infinity;
  const track=()=>{const x=reframe(g,s.body,t.frame,s.tick*DT),p=localToENH(x.position);maxDrift=Math.max(maxDrift,Math.hypot(p[0]-r.rootENH[0],p[1]-r.rootENH[1]));minHeight=Math.min(minHeight,p[2]-r.rootENH[2]);};
  for(const direction of ['descend','ascend'] as const){
   for(const w of terminalHullWaypoints(g,catalog,r.site,r.role,direction)){
    let k=0;while(!reached(g,s,w)&&k++<20000){s=stepFlight(g,s,guidance(g,s,w));track();assert.equal(s.phase,'flight',JSON.stringify({site:r.site,role:r.role,direction,tick:s.tick,maxDrift,minHeight}));n++;}
    assert(k<20000,'terminal motion timeout');
   }
  }
  total+=n;const original={...local,position:Vec.add(t.position,vec3(0,2,0))};
  const world=(x:typeof original,tt:number)=>reframe(g,x,SYSTEM,tt*DT);
  const a=world(original,tick),b=world(original,tick+1);
  assert(terminalHullSegmentClear(g,cert,{role:r.role,tick,start:a,end:b}));
  const neg=[{...original,position:Vec.add(original.position,vec3(.16,0,0))},{...original,position:Vec.sub(t.position,vec3(0,.01,0))},{...original,orientation:Q.multiply(original.orientation,Q.fromAxisAngle(Vec.UNIT_Y,Math.PI/180))},{...original,position:Vec.add(t.position,vec3(0,36,0))}];
  for(const x of neg){assert(!terminalHullSegmentClear(g,cert,{role:r.role,tick,start:a,end:world(x,tick+1)}));denied++;}
  assert(!terminalHullSegmentClear(g,cert,{role:'wrong',tick,start:a,end:b}));denied++;
  result.push({site:r.site,role:r.role,ticks:n,maxDriftM:maxDrift,minRootHeightAboveStanceM:minHeight,conservativeHullClearanceM:cert.clearanceM,rotationMarginM:cert.rotationMarginM,yawRadians:r.yawRadians});
 }
 assert.equal(result.length,24);assert.equal(checked,total);assert.equal(pointChecks,total);
 // No witness cannot fall back to point flight even with segmentClear true.
 const no=createSystem({...model,physical:{...model.physical!,segmentClear:()=>true,hullSegmentClear:undefined}});
 const t=hullLandingTarget(no,catalog,rows[0].site,rows[0].role),base=newFlight(rows[0].role,123456);
 const s:Flight={...base,phase:'flight',body:reframe(no,{...base.body,frame:t.frame,position:Vec.add(t.position,vec3(0,30,0)),orientation:t.orientation},SYSTEM,base.tick*DT)};
 const w=terminalHullWaypoints(no,catalog,rows[0].site,rows[0].role,'descend')[0];assert.equal(stepFlight(no,s,guidance(no,s,w)).phase,'failed');denied++;
 console.log('D19_TERMINAL_HULL '+JSON.stringify({rows:result,totalTicks:total,checked,pointChecks,denied,verifiedSourceFiles:sources.size,interpolation:'site-local linear + shortest-arc attitude; no independent runtime',closedHullOnly:true,gearMotionCertified:false,globalHullFlightCertified:false,candidateOnly:true,mountAllowed:false}));
});
