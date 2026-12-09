import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createSystem,SITES,SYSTEM,enhToLocal} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import type {SystemModel} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {newFlight,capture,planRoute,DT} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {Flight} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import {createHullLandingCatalog,hullLandingTarget,prepareHullLandingIntent} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-landing.ts';
import type {HullLandingStance,HullLandingSnapshot} from '../../../tools/asset-pipeline/import-source/sky-space-core/hull-landing.ts';
import {Vec,Quaternion as Q,reframe,vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
const B='assets-source/world-v4/review-d6-pre/',V='assets-source/world-v4/space/d19-landing-kit/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
test('D19 hull-required graph rejects point latch and validates 24 actual source-bound raised pose intents',()=>{
 const m=read(B+'d18-c17-composed-route-receipt.json'),v=read(V+'variant.json'),rows:HullLandingStance[]=[];
 for(const a of v.assetDefinitions)assert.equal(sha('public'+a.uri),a.sha256);
 const files=[...v.geometryProofs,v.rotatedAlternatives['candidate-x02'].geometryProof];
 for(const file of files){
  const p=read(file),terrain=m.rows.find((x:any)=>x.site===p.site);
  for(const r of p.rows)if(r.rampCertified)rows.push({site:p.site,role:r.role,rootENH:r.gearPlacementENH,yawRadians:r.yawRadians??0,terrainDigest:terrain.sourceDigest,terrainMeshHash:terrain.meshHash,gearSha256:r.gearSha256,rampSha256:r.rampSha256,geometryDigest:sha(file),gearSupportSha256:sha(v.assetDefinitions.find((a:any)=>a.assetId===r.gearAsset).sidecar),rampSupportSha256:sha(v.assetDefinitions.find((a:any)=>a.assetId===r.rampAsset).sidecar)});
 }
 const catalog=createHullLandingCatalog(rows);assert.equal(catalog.size,24);
 assert.throws(()=>createHullLandingCatalog([...rows,rows[0]]),/duplicate/);
 assert.throws(()=>createHullLandingCatalog(rows.slice(1)),/incomplete/);
 assert.throws(()=>createHullLandingCatalog(rows.map(r=>r.site==='candidate-x02'&&r.role==='expedition'?{...r,yawRadians:0}:r)),/invalid/);
 const sites=SITES.filter(s=>s.kind==='candidate').map(s=>({...s,bodyFixedAnchorRadius:m.rows.find((x:any)=>x.site===s.id).bodyFixedAnchorRadius}));
 const model:SystemModel={revision:'d19-hull-required-offline-v1',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites,physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,landingPolicy:'hull-required',segmentClear:()=>false}};
 const g=createSystem(model);let accepted=0,denied=0,rotated=0,maxError=0;
 for(const r of rows){
  const target=hullLandingTarget(g,catalog,r.site,r.role),tick=123456,base=newFlight(r.role,tick),generation=7;
  const local={...base.body,frame:target.frame,position:target.position,orientation:target.orientation,velocity:Vec.ZERO,angularVelocity:Vec.ZERO};
  const s:Flight={...base,phase:'flight',body:reframe(g,local,SYSTEM,tick*DT)};
  const proof:HullLandingSnapshot={site:r.site,role:r.role,graphRevision:model.revision,tick,generation,terrainDigest:r.terrainDigest,terrainMeshHash:r.terrainMeshHash,gearSha256:r.gearSha256,rampSha256:r.rampSha256,geometryDigest:r.geometryDigest,gearSupportSha256:r.gearSupportSha256,rampSupportSha256:r.rampSupportSha256,sweptHullClear:true,gearContactReady:true,rampSupportReady:true,hatchClosed:true,selectedShipLeaseReady:true};
  const call=(p:HullLandingSnapshot|null=proof,x:Flight=s,gen=generation)=>prepareHullLandingIntent(g,x,r.site,permit,catalog,gen,()=>p);
  const before=JSON.stringify(s),result=call();assert(result.requiresAuthority&&!result.mountAllowed&&result.kind==='hull-landing-intent-only');assert.equal(JSON.stringify(s),before);assert.equal(s.phase,'flight');accepted++;if(r.yawRadians)rotated++;maxError=Math.max(maxError,result.poseErrorM);
  const negatives:(()=>unknown)[]=[
   ()=>call(null),()=>call({...proof,generation:generation-1}),()=>call({...proof,tick:tick-1}),()=>call({...proof,graphRevision:'wrong'}),
   ()=>call({...proof,terrainDigest:'0'.repeat(64)}),()=>call({...proof,terrainMeshHash:'0'.repeat(64)}),()=>call({...proof,gearSha256:'0'.repeat(64)}),()=>call({...proof,rampSha256:'0'.repeat(64)}),()=>call({...proof,geometryDigest:'0'.repeat(64)}),()=>call({...proof,gearSupportSha256:'0'.repeat(64)}),()=>call({...proof,rampSupportSha256:'0'.repeat(64)}),
   ...(['sweptHullClear','gearContactReady','rampSupportReady','hatchClosed','selectedShipLeaseReady'] as const).map(k=>()=>call({...proof,[k]:false})),
   ()=>prepareHullLandingIntent(g,s,r.site,{...permit,device:'mobile'},catalog,generation,()=>proof),
   ()=>call(proof,{...s,body:reframe(g,{...local,position:Vec.add(local.position,vec3(.16,0,0))},SYSTEM,tick*DT)}),
   ()=>call(proof,{...s,body:reframe(g,{...local,orientation:Q.multiply(local.orientation,Q.fromAxisAngle(Vec.UNIT_Y,.6*Math.PI/180))},SYSTEM,tick*DT)}),
   ()=>call(proof,{...s,body:reframe(g,{...local,velocity:vec3(.2,0,0)},SYSTEM,tick*DT)}),
   ()=>call(proof,{...s,body:reframe(g,{...local,position:enhToLocal(sites.find(x=>x.id===r.site)!.entry)},SYSTEM,tick*DT)}),
   ()=>planRoute(g,s,r.site),()=>capture(g,s,r.site,permit,{sample:()=>({height:0,clear:true,revision:'fake'}),walk:()=>true}),
  ];
  for(const n of negatives){assert.throws(n);denied++;}
  if(r.yawRadians){assert.throws(()=>call(proof,{...s,body:reframe(g,{...local,orientation:Q.IDENTITY},SYSTEM,tick*DT)}));denied++;}
 }
 assert.equal(accepted,24);assert.equal(rotated,2);assert(maxError<.002);
 console.log('D19_HULL_INTENT '+JSON.stringify({accepted,rotated,denied,maxPoseErrorM:maxError,sourceBound:true,oldPointRouteCaptureDenied:true,phaseUnchanged:true,snapshotFixtureOnly:true,candidateOnly:true,mountAllowed:false}));
});
