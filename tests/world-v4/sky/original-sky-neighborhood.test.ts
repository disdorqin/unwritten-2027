import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createOriginalSkyEastStatic} from '../../../src/server/original-sky-east-static';
import {createOriginalSkyAcademyStatic} from '../../../src/server/original-sky-academy-static';
import {originalSkyAnnexNeighbourhoodSelection} from '../../../src/client/engine/world/original-sky-academy-intake';
import {loadOriginalSkyEastSupport} from '../../../src/client/engine/physics/original-sky-east-support';

test('original annex retains every occupied shell and keeps the closed academy door and cliff solid', async()=>{
 const west=await createOriginalSkyEastStatic(process.cwd(),true),annex=createOriginalSkyAcademyStatic(process.cwd(),true);
 const {registry,visualDependencies}=originalSkyAnnexNeighbourhoodSelection();
 const list=registry.chunks.flatMap(c=>c.instances);
 assert.equal(visualDependencies.size,77);
 assert.equal(list.length,376,'one previously owned receiving terrain instance remains outside this registry');
 assert.equal(new Set(list.map(i=>i.instanceId)).size,376);
 assert.equal(list.filter(i=>i.assetId.endsWith('.d-r5-aligned')).length,8);
 assert(registry.chunks.every(c=>!Object.hasOwn(c,'portals')));
 // The shipping loader rejects a strict mount if a blocker is named as
 // a floor owner. Every exact S pin, including the closed leaves, remains.
 const pinned=new Map([...Object.values(registry.sharedAssets??{}),...registry.chunks.flatMap(c=>c.assets??[])].map(a=>[a.assetId,a]));
 for(const a of pinned.values()){
  const c=a.collision;
  assert(c.sha256&&c.byteLength,'all physical roles retain their exact S pin');
  const sidecar=JSON.parse(Buffer.from(await annex.supportBytes(c.uri)).toString('utf8'));
  assert.equal(c.supportRequired,((sidecar.floors?.length??0)+(sidecar.surfaces?.length??0))>0,a.assetId);
 }
 assert.equal(pinned.get('uw.sky.academy.door-left')!.collision.supportRequired,false);
 assert.equal(pinned.get('uw.sky.academy.decks')!.collision.supportRequired,true);
 const authority=await loadOriginalSkyEastSupport(west.supportBytes,undefined,true,{registry,read:annex.supportBytes});
 assert.equal(authority.sampled(134.87,32,750,.035),750);
 assert.equal(authority.sampled(224,94.5,750,.035),750);
 assert.equal(authority.sampled(126,100,750,.035),undefined,'residential cliff remains void');
 const stopped=authority.sampled(224,96.3768,750.1,.10);
 assert.equal(stopped,undefined,'the original double leaf is still closed under production capsule rules');
 const older=await loadOriginalSkyEastSupport(west.supportBytes,undefined,true);
 assert.equal(older.sampled(224,94.5,750,.035),undefined,'disabled neighborhood must not silently grant movement');

 // Verify a continuous legal route against real authoritative checks,
 // including the original residences between the bridge and academy area.
 const start={east:135,north:32,height:750},goal={east:224,north:94.5,height:750};
 const plan=[start,{east:176,north:32,height:750},{east:192,north:45,height:750},{east:209,north:66,height:750},goal];
 let checks=0,blocked=0;
 for(let i=1;i<plan.length;i++){
  const a=plan[i-1]!,b=plan[i]!,m=Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.14);
  for(let j=1;j<=m;j++){
   const p={east:a.east+(b.east-a.east)*(j-1)/m,north:a.north+(b.north-a.north)*(j-1)/m,height:750};
   const q={east:a.east+(b.east-a.east)*j/m,north:a.north+(b.north-a.north)*j/m,height:750};
   if(!authority.canStep(p,q,()=>false)||!authority.canStep(q,p,()=>false))blocked++;
   checks++;
  }
 }
 // This specific shell layout may need a small detour. Do not accept this
 // route or change a blocker to make an obsolete straight-line guide pass.
 console.log(JSON.stringify({sourceApproachSamples:checks,blockedStraightLineSamples:blocked}));
 assert(checks>800);assert.equal(blocked,0,'fixed original approach must clear all authored blockers both ways');
});
