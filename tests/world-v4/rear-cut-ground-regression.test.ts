/** Compare the actual original cut road to the fixed C GLB-derived S.
 * The historical Q1 source fixture is not altered: the new 4.0 selection must
 * independently avoid resurrecting the raster it removed. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createTownD2R30ProductionHost} from '../../tools/voxel-tavern/town-blockout/town-d2-r30-production-host';
import {createA32SouthSectorInstaller} from '../../tools/voxel-tavern/town-blockout/town-a32-south-installer';
import {installWestSectorAsync,createEastSectorInstaller} from '../../tools/voxel-tavern/town-blockout/town-d2-r30-sector-installers';
import {surveyA32SouthRoadJoint} from '../../tools/voxel-tavern/town-blockout/town-a32-south-road';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {loadOriginalRearGround} from '../../src/client/engine/world/original-rear-ground';
test('original southern cut has no phantom raster support in the pinned 4.0 exact S',async()=>{
 const bytes=async(uri:string)=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer;
 const {registry}=await loadOriginalRearGround({fetchBytes:bytes});
 const index=new SupportIndex(),releases:(()=>void)[]=[];
 const host=createTownD2R30ProductionHost({arrivalHeight:347,includeRopeway:false,deferDetails:true});
 try{
  const survey=surveyA32SouthRoadJoint(host.trail,host.surfaceAt);
  host.install('A',createA32SouthSectorInstaller());
  await host.installAsync('B',(p,valid)=>installWestSectorAsync(p,{valid,yieldTask:async()=>{}}));
  host.install('C2',createEastSectorInstaller());
  for(const c of registry.chunks){
   const a=registry.sharedAssets![c.assetIds![0]],i=c.instances[0],s=JSON.parse(readFileSync('public'+a.collision.uri,'utf8'));
   for(const p of toSupportColliders(parseCollisionSidecar(s,a.assetId),i.instanceId,i.transform,{domainId:c.domainId}).surfaces)releases.push(index.registerSurface({...p,chunkId:c.chunkId,instanceId:i.instanceId}));
  }
  let samples=0,ghost=0,maxError=0,maxOldGhost=0,missing=0;
  for(const p of survey.grade.profile){
   const e=p.east,n=p.north,actual=host.supportAt(e,n),raw=host.collision.surfaceAt(e,n);
   assert(actual!==undefined&&raw!==undefined);
   const q=index.query({east:e+300,north:n+676,heightH:actual+.43,maxDrop:1.2,domainId:'summit'});
   if(!q){missing++;continue;}
   maxError=Math.max(maxError,Math.abs(q.topH-actual));samples++;
   assert(Math.abs(q.topH-actual)<.005,'source-exact road support drift '+[e,n,actual,q.topH]);
   if(raw>actual+.06&&raw<actual+.45){
    const live=host.supportNearFeet(e,n,raw);assert(live!==undefined);
    assert(Math.abs(live-actual)<.005,'live server must not restore the removed raster');ghost++;maxOldGhost=Math.max(maxOldGhost,raw-actual);
    const newFoot=index.query({east:e+300,north:n+676,heightH:raw+.43,maxDrop:1.2,domainId:'summit'});
    assert(newFoot&&Math.abs(newFoot.topH-actual)<.005);
   }
  }
  assert(ghost>0&&missing===0);
  console.log('C_REAR_NO_GHOST '+JSON.stringify({samples,ghost,maxError,maxOldGhost,missing,productionQ1PatchConsumed:true}));
 }finally{for(const release of releases.reverse())release();host.dispose()}
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
