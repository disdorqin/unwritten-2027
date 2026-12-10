import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {bindWestLipFence} from '../../../src/client/engine/world/west-lip-fence';
import {createTerrainGrid,worldBounds} from '../../../tools/voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from '../../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
test('scoped player contact matches both original lip panels, gap, top and release',()=>{
 const terrain=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>terrain.groundHeightAt(0,n)),index=new SupportIndex(),off=bindWestLipFence(index);
 const {east:e,north:n,height:h}=road.lip;
 for(const r of [.12,.27,.4])for(let x=-.6;x<=.6;x+=.1)for(let y=-5;y<=5;y+=.125)for(const standH of [h,h+2,h+2.02]){
  const east=e+1+x,north=n+y;
  assert.equal(index.bodyBlocked({east,north,standH,radius:r,domainId:'west'}),road.fenceBlocks(east,north,standH,r));
 }
 const q={east:e+1,north:n+3.25,standH:h,radius:.27};assert.ok(index.bodyBlocked({...q,domainId:'west'}));assert.equal(index.bodyBlocked({...q,domainId:'town'}),false);
 off();off();assert.equal(index.bodyBlocked({...q,domainId:'west'}),false);
});

import {westLipGroundStep,westLipFenceOwner} from '../../../src/client/engine/world/west-lip-fence';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {parseCollisionSidecar,toSupportColliders} from '../../../src/client/engine/physics/collision-sidecar';
test('signed west N162 terrain selects original foot centre, never a 27cm rim sample or an unrelated floor',()=>{
 const dir=new URL('../../../public/models/world-v4/legacy/c/crater-r1/',import.meta.url);
 const r=JSON.parse(readFileSync(new URL('registry.json',dir),'utf8')),c=r.chunks.find((c:{chunkId:string})=>c.chunkId==='q1-crater/0:0'),i=c.instances[0],a=r.sharedAssets[i.assetId],b=readFileSync(new URL('0.0.collision.json',dir)),pin=createHash('sha256').update(b).digest('hex');
 assert.equal(pin,a.collision.sha256);
 const raw=JSON.parse(gunzipSync(Buffer.from(JSON.parse(b.toString()).data,'base64')).toString());
 const surface=toSupportColliders(parseCollisionSidecar(raw,i.assetId),'original-west/'+i.instanceId,i.transform,{domainId:'west'}).surfaces.find(s=>s.id.endsWith(':surface:canonical-ground'))!;
 const selector=westLipGroundStep(westLipFenceOwner,'west',pin,surface).walkSupport!;
 const q={east:-72.40851673578946,north:162,standH:8.57217337814521,maxStep:.43};
 assert.ok(Math.abs(selector(q)!-8.592880610965464)<.00002);
 assert.ok(surface.sample(q.east+.27,q.north)!.heightH-selector(q)!>.12);
 assert.equal(selector({...q,standH:q.standH+3}),undefined);assert.equal(selector({...q,north:166}),undefined);
 assert.equal(westLipGroundStep(westLipFenceOwner,'west','wrong-pin',surface).walkSupport,undefined);
 assert.equal(westLipGroundStep(westLipFenceOwner,'town',pin,surface).walkSupport,undefined);
});
