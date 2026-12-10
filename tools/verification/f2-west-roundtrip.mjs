/** Run from repository root in the integrated 4.0 host: node --import tsx tools/verification/f2-west-roundtrip.mjs
 * Real pinned client S and original server authority, no account or GPU. This is not a player input receipt. */
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {createWestCraterStatic} from '../../src/server/west-crater-static.ts';
import {loadOriginalWestCraterWalk} from '../../src/client/engine/world/original-west-crater-walk.ts';
import {bindWestLipFence,westLipGroundStep} from '../../src/client/engine/world/west-lip-fence.ts';
import {buildBR30NativeRoute} from '../../tools/verify-b-r30-native-route.ts';
import {SupportIndex} from '../../src/client/engine/physics/support.ts';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar.ts';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim.ts';
const get=await createWestCraterStatic('public/models'),bytes=async uri=>{const x=await get.read(uri.split('?')[0]);if(!x)throw Error(uri);return Uint8Array.from(x.bytes).buffer};
const {registry:r}=await loadOriginalWestCraterWalk({fetchBytes:bytes}),s=new SupportIndex();let chunks=0;
for(const c of r.chunks.filter(c=>c.domainId==='west')){chunks++;
 for(const i of c.instances){const a=r.sharedAssets[i.assetId];if(!a.collision.uri)continue;
 let data=JSON.parse(new TextDecoder().decode(await bytes(a.collision.uri))); if(data.encoding==='gzip-json-base64-v1'){assert.ok(Number.isSafeInteger(data.decodedBytes)&&data.decodedBytes>0&&data.decodedBytes<=8*1024*1024);const decoded=gunzipSync(Buffer.from(data.data,'base64'),{maxOutputLength:data.decodedBytes});assert.equal(decoded.length,data.decodedBytes);data=JSON.parse(decoded.toString())}
 const col=toSupportColliders(parseCollisionSidecar(data,i.assetId),i.instanceId,i.transform,{domainId:c.domainId});
 for(const b of [...col.floors,...col.blockers])s.insert({...b,chunkId:c.chunkId,instanceId:i.instanceId});
 for(const surf of col.surfaces)s.registerSurface({...surf,...westLipGroundStep(c.chunkId,c.domainId,a.collision.sha256,surf),chunkId:c.chunkId,instanceId:i.instanceId});
 }}
bindWestLipFence(s);

import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy.ts';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority.ts';
const {points,floor}=buildBR30NativeRoute(),origin=points[0],server=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(Date.now),now:Date.now,dawnEpoch:Date.now()-1000});
// The following turns are on original ground. Final coordinates are original workstations' operator foot, not machine centres.
const stops={"weighing":[[-60,151.8,10.77731]],"calibration":[[-70.53351673578946,150,10.777309999999998],[-68.53351673578946,143,10.77731],[-65.55,139,10.77731]],"turnout":[[-44.53351673578946,161,10.77731],[-41.53351673578946,160,10.77731],[-35.53351673578946,165,10.77731],[-36.53351673578946,167,10.77731],[-37,167.05,10.77731]],"sorting":[[-69.53351673578946,157,10.77731],[-69.53351673578946,154,10.77731],[-104.53351673578946,124,10.77731],[-115.53351673578946,121,10.77731],[-134.53351673578948,115,10.77731],[-143.05,100.5,10.77731]],"bellows":[[-69.53351673578946,157,10.77731],[-69.53351673578946,154,10.77731],[-86.53351673578946,139,10.77731],[-100.53351673578946,132,10.77731],[-117.53351673578946,129,10.77731],[-160.5,124.05,10.77731]]};
assert.equal(chunks,50);assert.equal(points.length,105);
try{
 const paths=[['original-spiral',[...points,floor]],...Object.entries(stops).map(([id,triples])=>[id,[origin,...triples.map(([east,north,height])=>({east,north,height}))]])];
 for(const [id,path] of paths){
  const sim=new LocalWalkSim(origin,s);sim.setDomainId('west');let frames=0,metres=0,checks=0;
  // For the curved spiral, the original source supplies closely spaced H. A long level-ish workshop
  // shortcut still samples the actual mounted ground: do not linearly invent its intermediate heights.
  for(const q of [...path,...path.slice(0,-1).reverse()]){
   let arrived=false;
   for(let tick=0;tick<8000;tick++){
    const p=sim.pose,de=q.east-p.east,dn=q.north-p.north,d=Math.hypot(de,dn);
    if(d<.005){arrived=true;break}
    const gain=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),n=sim.update(1/60,{right:gain*de/d,forward:gain*dn/d,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    assert.ok(!sim.blockedCount&&n.grounded,id+' lost client footing');frames++;metres+=Math.hypot(n.east-p.east,n.north-p.north);
    assert.ok(server.mountedGuestMotion.supportsStep('west',p,n,.10)&&server.mountedGuestMotion.supportsStep('west',n,p,.10),id+' rejected by original server at '+JSON.stringify(n));checks++;
   }
   assert.ok(arrived,id+' step budget exhausted');
  }
  console.log(JSON.stringify({id,chunks,frames,metres,checks,final:sim.pose}));
 }
}finally{server.dispose()}
