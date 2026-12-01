import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createUndergroundWaterState} from '../src/presence/underground-water-state';
import {createMountedPresenceUnderground} from '../tools/voxel-tavern/town-blockout/mounted-presence-underground';
import {mountWestCraterRoad} from '../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTerrainGrid,worldBounds} from '../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {firstMineConnectionDatum} from '../src/shared/underground-second-mine-presence-domain';
import {r30DepthLinks,r30LinkPoint} from '../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {undergroundTransferConnections} from '../tools/voxel-tavern/town-blockout/underground-world-transfer-policy';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld,validatePresenceWorldDomains} from '../src/presence/world-domain-registry';
test('D-J01 physical underground ramp policy uses C/C2 geometry, water and wire quantization',async()=>{
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const epoch=1795850000000;let now=epoch;
 const water=createUndergroundWaterState({dawnEpoch:epoch,now:()=>now});
 const host=createMountedPresenceUnderground({road,water});assert.ok(host);
 const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains),principal='1'.repeat(32);
 const links=undergroundTransferConnections.filter(l=>l.id.includes('/ramp-'));
 assert.equal(links.length,8);
 const quantize=(domain:string,p:{east:number;north:number;height:number})=>{
  const d=domains.get(domain)!,l=worldFootToPresenceLocal(d,p)!;assert.ok(l);
  return presenceLocalFootToWorld(d,{east:Math.round(l.east*100)/100,north:Math.round(l.north*100)/100,height:Math.round(l.height*100)/100})!;
 };
 try{
  for(const l of links){
   const p=quantize(l.fromDomain,l.departure);
   const r={playerId:'peer',principalId:principal,sourceDomain:l.fromDomain,targetDomain:l.toDomain,sourceRevision:0,requestId:'test-'+l.id,acceptedPose:{...p,yaw:0}};
   assert.equal(host.transfer.accepts(l.fromDomain,l.toDomain),true);
   const result=await host.transfer.resolve(r,principal);
   assert.equal(result.kind,'accepted',JSON.stringify({link:l.id,result,water:water.tonight()}));
   assert.equal((await host.transfer.resolve({...r,principalId:undefined},principal)).kind,'rejected');
   assert.equal((await host.transfer.resolve({...r,acceptedPose:{...r.acceptedPose,height:p.height+1}},principal)).kind,'rejected');
  }
  assert.equal(host.transfer.accepts('underground/mine','underground/mine-2'),false);
  assert.equal(host.transfer.accepts('west','underground/mine'),false);
  for(const link of r30DepthLinks){
   const domain='underground/link/'+link.id,n=Math.ceil(link.length);
   for(let i=0;i<n;i++){
    const from=quantize(domain,r30LinkPoint(link,i*link.length/n)!);
    const to=quantize(domain,r30LinkPoint(link,(i+1)*link.length/n)!);
    assert.ok(host.supportsStep(domain,from,to),link.id+' step '+i);
    assert.ok(host.supportsStep(domain,to,from),link.id+' reverse '+i);
   }
   const from=r30LinkPoint(link,link.length/2)!,to={...from,height:from.height+2};
   assert.equal(host.supportsStep(domain,from,to),false);
  }
  const {landing,yaw,localPool}=firstMineConnectionDatum;
  const low=(z:number)=>({east:landing.east+Math.sin(yaw)*(z-localPool[2]),north:landing.north-Math.cos(yaw)*(z-localPool[2]),height:-91});
  assert.ok(host.supportsStep('underground/mine',low(33),low(33.2),.1),'real crouch motion');
  assert.equal(host.supportsStep('underground/mine',low(33),low(33.5),.1),false,'server time prevents sprint through low opening');
  console.log('eight real portal transitions and 508 directional corridor segments verified');
 }finally{host.dispose();}
});
