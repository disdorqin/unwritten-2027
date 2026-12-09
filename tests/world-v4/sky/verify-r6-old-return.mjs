/* R6 return audit: use the existing legacy canonical terrain and POI
 * support, no new domain registration or transfer. Only the 16m strip. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {GOAL_A_DOMAINS} from '../../../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains.ts';
import {createGoalADomainHost} from '../../../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-domain-host.ts';
import {supportAtRegion} from '../../../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region.ts';
import {blocked} from '../../../tools/voxel-tavern/town-blockout/alien-world/core/terrain-handoff.ts';
import {buildGoalBFloatingGardenTerrain} from '../../../tools/voxel-tavern/town-blockout/goal-b-floating-garden-terrain.ts';
import {buildGoalBFloatingGardenDome} from '../../../tools/voxel-tavern/town-blockout/goal-b-floating-garden-dome.ts';
import {buildFloatingGardenIsles} from '../../../tools/voxel-tavern/town-blockout/alien-world/geometry/floating-garden-isles.ts';
import {buildGoalBFloatingGardenPois} from '../../../tools/voxel-tavern/town-blockout/goal-b-floating-garden-pois.ts';
import {getGoalBExpeditionManifest} from '../../../tools/voxel-tavern/town-blockout/goal-b-expedition-manifest.ts';
import {defaultPresenceWorldDomains,presenceLocalFootToWorld,worldFootToPresenceLocal} from '../../../src/presence/world-domain-registry.ts';
const AB='053d5b81f6c99351cfb000e0696b443a1f879343',base='assets-source/world-v4/review-d6-pre/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const activities=JSON.parse(fs.readFileSync(base+'activities-candidate.json'));
const sourceHashes={};
const root='tools/voxel-tavern/town-blockout/';
const paths=[root+'alien-world/core/index.ts',root+'alien-world/core/goal-a-domains.ts',root+'alien-world/core/terrain-surfaces.ts',root+'alien-world/geometry/goal-a-region.ts',root+'alien-world/geometry/goal-a-domain-host.ts',root+'goal-b-floating-garden-terrain.ts',root+'goal-b-floating-garden-dome.ts',root+'goal-b-floating-garden-pois.ts',root+'alien-world/geometry/floating-garden-isles.ts',root+'goal-b-expedition-manifest.ts','src/presence/world-domain-registry.ts'];
for(const p of paths){
 const b=execFileSync('git',['show',AB+':'+p]);const working=fs.readFileSync(p);
 assert.equal(working.toString().replace(/\r\n/g,'\n'),b.toString().replace(/\r\n/g,'\n'),p+' source drift');
 sourceHashes[p]=sha(b);
}
const results=[];
for(const d of activities.candidateLandings){
 if(process.argv[2]&&d.oldReferenceDomain!==process.argv[2])continue;
 const id=d.oldReferenceDomain,manifest=getGoalBExpeditionManifest(id),domain=defaultPresenceWorldDomains.find(x=>x.id===id);
 assert(manifest&&domain);assert.deepEqual([manifest.entry.east,manifest.entry.north],[64,64]);assert.deepEqual([manifest.return.east,manifest.return.north],[80,64]);
 assert.deepEqual([domain.origin.east,domain.origin.north],d.oldOriginEN);
 let support,isBlocked,dispose,anchor,oldReturnTest=null,scope;
 const ga=GOAL_A_DOMAINS.find(x=>x.id===id);
 if(ga){
  const host=createGoalADomainHost(8),prepared=host.prepare(id,8);
  assert.equal(prepared.status,'ready',JSON.stringify(prepared));
  const scene=host.currentScene();anchor=prepared.info.return;
  support=(east,north,h)=>supportAtRegion(scene,east,north,h===undefined?undefined:{footHeight:h,maxRise:.22,maxDrop:.35})?.height;
  isBlocked=(e,n,h)=>blocked(scene.colliders,{east:e,north:n,height:h},.32,1.7,true,.32);
  dispose=()=>host.dispose();oldReturnTest=host.returnAt(80,64,anchor.height).status;
  scope='legacy Goal-A real local region geometry and collision; returnAt candidate intent only';
 }else{
  const terrain=buildGoalBFloatingGardenTerrain(id,[],'legacy');let scene;
  if(id==='alien-garden-dome'){
   scene=buildGoalBFloatingGardenDome({supportAt:terrain.supportAt,blocked:terrain.blocked});
   anchor=scene.anchors.return;support=(e,n,h)=>scene.surfaceAt(e,n,h??terrain.supportAt(e,n))?.height;
   isBlocked=(e,n,h)=>scene.blocked(e,n,h,.28,1.7);
   dispose=()=>{scene.dispose();terrain.dispose();};
  }else{
   const islands=buildFloatingGardenIsles({terrainSupport:terrain.supportAt});
   const pois=buildGoalBFloatingGardenPois({supportAt:terrain.supportAt,blocked:terrain.blocked,islandSupportAt:(e,n,h)=>islands.surfaceAt(e,n,h)?.height,islandBlocked:(e,n,h,r,b)=>islands.blocked(e,n,h,b,r)});
   anchor=pois.anchors.return;
   support=(e,n,h)=>islands.surfaceAt(e,n,h??terrain.supportAt(e,n))?.height??terrain.supportAt(e,n);
   isBlocked=(e,n,h)=>islands.blocked(e,n,h,1.7,.28)||pois.blocked(e,n,h,.28,1.7);
   dispose=()=>{pois.dispose();islands.dispose();terrain.dispose();};
  }
  scope='legacy exact GA21 terrain and original POI/return fixtures; decorative groves/wetland not mounted';
 }
 try{
  assert(anchor&&[anchor.east,anchor.north].every(Number.isFinite));assert.equal(anchor.east,80);assert.equal(anchor.north,64);
  assert(Number.isFinite(anchor.height));const entryH=support(64,64);
  const oldReturnH=support(80,64,anchor.height);
  assert(Number.isFinite(entryH)&&Number.isFinite(oldReturnH));
  const oldWire={east:80,north:64,height:oldReturnH};
  const world=presenceLocalFootToWorld(domain,oldWire);assert.deepEqual(worldFootToPresenceLocal(domain,world),oldWire);
  const bad=[];let maxRise=0,maxDrop=0,count=0,last=entryH;
  for(let step=0;step<=160;step++){
   const east=64+step*.1,north=64,h=support(east,north,last);
   if(h===undefined){bad.push({east,north,reason:'missing old support'});last=support(east,north)??last;continue;}
   maxRise=Math.max(maxRise,h-last);maxDrop=Math.max(maxDrop,last-h);last=h;
   if(isBlocked(east,north,h))bad.push({east,north,height:h,reason:'old blocker'});
   count++;
  }
  // Preserve gate posts and approach the opening from its north side.
  let detour=null;
  if(id==='alien-garden-isles'){
   const pts=[[64,64],[64,66],[80,66],[80,64]],errors=[];let h=entryH,rise=0,drop=0,n=0;
   for(let seg=0;seg<pts.length-1;seg++){
    const a=pts[seg],b=pts[seg+1],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.1);
    for(let k=0;k<=steps;k++){
     const e=a[0]+(b[0]-a[0])*k/steps,no=a[1]+(b[1]-a[1])*k/steps,nh=support(e,no,h);
     if(nh===undefined){errors.push({e,no,reason:'missing support'});continue;}
     rise=Math.max(rise,nh-h);drop=Math.max(drop,h-nh);h=nh;n++;
     if(isBlocked(e,no,h))errors.push({e,no,reason:'blocked'});
    }
   }
   detour={pointsEN:pts,lengthM:20,samples:n,maxRise:rise,maxDrop:drop,bad:errors,pass:errors.length===0&&Math.abs(h-oldReturnH)<1e-6};
   assert(detour.pass,JSON.stringify(detour));
  }
  const row={domain:id,detour,oldEntryLocalENH:[64,64,entryH],oldReturnLocalENH:[80,64,oldReturnH],actualReturnFixture:anchor,worldReturn:world,wireRoundtrip:true,oldReturnBlocked:isBlocked(80,64,oldReturnH),oldReturnTest,straightStrip:{samples:count,bad,maxRise,maxDrop},newCandidateLandingENH:d.candidateLandingENH,oldAuthorityUnchanged:true,scope};
  results.push(row);console.log('ROW '+JSON.stringify(row));
 }finally{dispose();}
}
console.log('R6_OLD_RETURN '+JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:AB,sourceHashes,results,scope:'preserve exact legacy domain coordinates and old support; new terrain may differ; no transfer, old world modification or authority'}));
