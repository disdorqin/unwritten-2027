import {exactPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
/** One physical six-site graph, real C17 composed chart origins, actual
 * D GLB-verified central pad columns. Point flight from a 30m hover fixture,
 * capture, walking and lift-off. Not full orbit, hull or live authority. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createSystem,siteFrame,enhToLocal,siteWorld,worldToSite,SYSTEM,getFlightSite,SITES} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import type {BodyId,ENH,FlightSite,SystemModel} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {newFlight,launch,stepFlight,planRoute,guidance,reached,capture,disembark,walk,board,DT} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {Flight,SurfaceProvider,Waypoint} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import {Vec,Quaternion as Q,vec3,reframe} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
import type {Vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
type V=[number,number,number];
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
const dot=(a:V,b:V)=>a.reduce((s,x,i)=>s+x*b[i],0);
test('D18 real authored pad final approach and lift-off for all six sites on one graph',()=>{
 const seam=read(B+'d18-authored-site-seams-receipt.json'),composed=read(B+'d18-c17-composed-route-receipt.json'),columns=read(B+'d18-pad-column-receipt.json'),R=read(B+'registry-candidate.json');
 assert(composed.singleSixSiteGraph&&columns.candidateOnly&&!columns.mountAllowed);
 const data=SITES.filter(s=>s.kind==='candidate').map(s=>{
  const c=columns.rows.find((x:any)=>x.site===s.id),r=seam.rows.find((x:any)=>x.candidate===s.id),m=composed.rows.find((x:any)=>x.site===s.id);
  assert(c&&r&&m&&c.conservativeOverlappingTriangles===0&&c.actualPad.topRayCount===81&&c.actualPad.maxTopErrorM<.002);
  assert.deepEqual(c.padENH,s.entry);
  for(const q of c.actualNearMeshes){const p=R.placements[q.placement],a=R.assetDefinitions[p.assetId];assert.equal(sha('public'+a.visual.lods[0].uri),q.sha256);}
  const p=R.placements[c.actualPad.placement],a=R.assetDefinitions[p.assetId];exactPinnedJson(fs.readFileSync(a.collision.uri),c.actualPad.supportSha256,R.sidecarIndex[p.assetId].source.bytes);
  assert.equal(dot(r.rigidAnchor,r.basis.up),m.bodyFixedAnchorRadius);
  return {s,c,r,m,site:{id:s.id,planet:s.planet,entry:s.entry,return:s.return,lat:s.lat,lon:s.lon,bodyFixedAnchorRadius:m.bodyFixedAnchorRadius} as FlightSite};
 });
 const local=(d:typeof data[number],p:Vec3):V=>{const r=d.r,rel=[p.x-r.rigidAnchor[0],p.y-r.rigidAnchor[1],p.z-r.rigidAnchor[2]] as V;return [dot(rel,r.basis.east)+64,dot(rel,r.basis.north)+64,dot(rel,r.basis.up)];};
 const world=(d:typeof data[number],p:ENH)=>{const r=d.r;return vec3(...r.rigidAnchor.map((v:number,i:number)=>v+r.basis.east[i]*(p[0]-64)+r.basis.north[i]*(p[1]-64)+r.basis.up[i]*p[2]) as V);};
 const inside=(d:typeof data[number],p:V)=>p[0]>=d.c.columnMinENH[0]&&p[0]<=d.c.columnMaxENH[0]&&p[1]>=d.c.columnMinENH[1]&&p[1]<=d.c.columnMaxENH[1]&&p[2]>=d.s.entry[2]-.002&&p[2]<=d.c.columnMaxENH[2];
 let segmentChecks=0,segmentRejects=0;
 const segmentClear=(body:BodyId,a:Vec3,b:Vec3)=>{
  segmentChecks++;
  // Convex certified column means both endpoints imply the whole swept
  // point segment is within it. 2mm contact tolerance only at actual pad.
  // Outside the small certified volume fail closed, never native fallback.
  const ok=data.some(d=>d.s.planet===body&&inside(d,local(d,a))&&inside(d,local(d,b)));
  if(!ok)segmentRejects++;
  return ok;
 };
 const model:SystemModel={revision:'d18-six-pad-final-approach-offline-v1',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites:data.map(d=>d.site),physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,segmentClear}};
 const g=createSystem(model),rows=[];
 const travel=(s:Flight,w:Waypoint)=>{let n=0;while(!reached(g,s,w)&&n++<10000){s=stepFlight(g,s,guidance(g,s,w));assert.equal(s.phase,'flight','point flight left certified column: '+JSON.stringify({tick:s.tick,site:s.site,position:s.body.position}));}assert(n<10000,'final approach timeout');return {s,n};};
 for(let k=0;k<data.length;k++){
  const d=data[k],site=getFlightSite(g,d.s.id),h=site.entry[2],hostTick=10000*k+123,before=segmentChecks;
  const surface:SurfaceProvider={sample:(id,e,n)=>id===site.id&&inside(d,[e,n,h])?{height:h,clear:true,revision:d.m.sourceDigest+':'+d.c.actualPad.supportSha256}:null,walk:(id,from,to)=>id===site.id&&inside(d,[...from] as V)&&inside(d,[...to] as V)&&Math.abs(to[2]-h)<.002};
  const denied:SurfaceProvider={sample:(id,e,n)=>{const q=surface.sample(id,e,n);return q?{...q,clear:false}:null;},walk:()=>false};
  let f=newFlight('expedition',hostTick);
  // Explicit fixture starts at 30m hover relative to actual authored frame.
  // Not a launch from dock, nor a fabricated teleport in live gameplay.
  f={...f,phase:'flight',body:reframe(g,{...f.body,frame:siteFrame(site.id),position:enhToLocal([64,64,h+30]),orientation:Q.IDENTITY,velocity:Vec.ZERO,angularVelocity:Vec.ZERO},SYSTEM,hostTick*DT)};
  const legs=planRoute(g,f,site.id).slice(-2);assert.equal(legs.length,2);
  let approachTicks=0;for(const w of legs){const x=travel(f,w);f=x.s;approachTicks+=x.n;}
  assert.throws(()=>capture(g,f,site.id,permit,denied),/unverified support/);
  f=capture(g,f,site.id,permit,surface);assert.equal(f.phase,'landed');
  const captured=worldToSite(g,site.id,siteWorld(g,site.id,site.entry,f.tick*DT),f.tick*DT);assert(Math.hypot(...captured.map((x,i)=>x-site.entry[i]))<.002);
  f=disembark(f,permit,surface,g);let walkSamples=0;
  for(const [e,n] of [[64.25,64],[64.5,64],[64.5,64.25],[64.5,64.5],[64.25,64.5],[64,64.5],[64,64.25],[64,64]]){f=walk(f,[e,n,h],surface);walkSamples++;}
  assert.throws(()=>walk(f,[64.5,64.5,h],surface),/step too large/);
  f=board(f,permit,g);f=launch(g,f,permit);
  const w=planRoute(g,f,site.id).at(-3)!;assert.equal(w.point.y,h+30);
  const out=travel(f,w);f=out.s;
  assert(segmentClear(d.s.planet,world(d,[64,64,h]),world(d,[64,64,h+30])));
  assert(!segmentClear(d.s.planet,world(d,[64,64,h+1]),world(d,[64,64,h-.1])));
  assert(!segmentClear(d.s.planet,world(d,[64,64,h+1]),world(d,[66,64,h+1])));
  rows.push({site:site.id,hostTick,approachTicks,liftOffTicks:out.n,walkSamples,segmentChecks:segmentChecks-before,deniedCapture:true,groundPenetrationRejected:true,columnExitRejected:true,fuel:f.fuel,finalPhase:f.phase,sourceDigest:d.m.sourceDigest});
 }
 console.log('D18_PAD_APPROACH '+JSON.stringify({rows,segmentChecks,segmentRejects,sharedGraph:true,pointOnly:true,startFixtureHoverM:30,candidateOnly:true,mountAllowed:false,scope:'actual verified central pad column; final approach/capture/walk/board/lift-off, no complete interplanetary journey, hull, pressure, water, visitor or server authority'}));
});
