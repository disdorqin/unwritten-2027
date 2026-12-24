import {Ray,Vec3,BoundingBox,Entity} from 'playcanvas';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readOriginalSnake,originalSnakeIds,originalSnakeSpawns,originalMeleeIds,meleeSpecies,readOriginalCreatures,readMineSnowState,offeredSnowSite,originalSnowGatherRay,applyOriginalCreaturePhase} from '../../src/client/engine/world/original-r30-snake';
import * as pins from '../../src/shared/original-workface-pins';
import {minerArt,minerSpawns,snowGroupSpawns,snowSites,snowArt,snowSiteVisual} from '../../src/shared/original-mine-encounter-pins';
const living={id:'mine1/90-D-01/1',species:'rock-snake',at:{east:12.78739738161984,north:166.9615814682855},phase:'rest',remainingHits:1};
const snap=(actors:unknown[],held='pickaxe')=>({encounters:{actors},held});
test('only the exact original rock snake and genuine held-tool state are presented',()=>{
 const head=readOriginalSnake(snap([living]));
 assert.equal(head?.hits,1);assert.equal(head?.pickaxe,true);
 assert.equal(readOriginalSnake(snap([living],'empty'))?.pickaxe,false);
 assert.equal(readOriginalSnake(snap([...Array(2).fill(living)])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,species:'snow-clump'}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,at:{east:40,north:100}}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,id:'mine1/90-D-01/2'}])),undefined);
});
test('defeated is a precise server assertion, not a prediction from rendered actors',()=>{
 assert.equal(readOriginalSnake(snap([{...living,phase:'defeated',remainingHits:0}]))?.phase,'defeated');
 assert.equal(readOriginalSnake(snap([{...living,phase:'defeated'}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,remainingHits:0}])),undefined);
 assert.equal(readOriginalSnake(snap([{...living,remainingHits:2}])),undefined);
});
test('the two art bytes and revised conservative sidecar exactly match their declared pins',()=>{
 for(const p of [pins.originalSnakeVisual,pins.originalSnakePose,pins.waterlineSupport]){
  const b=readFileSync(new URL('../../public'+p.uri,import.meta.url));assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);
 }
});

test('three distinct original rock snakes retain per-slot and held-tool authority',()=>{
 for(const id of originalSnakeIds){
  const [east,north]=originalSnakeSpawns[id],actor={...living,id,at:{east,north}};
  assert.equal(readOriginalSnake(snap([actor]),id)?.id,id);
  assert.equal(readOriginalSnake(snap([actor],'empty'),id)?.pickaxe,false);
  assert.equal(readOriginalSnake(snap([actor,actor]),id),undefined);
  assert.equal(readOriginalSnake(snap([{...actor,at:{east:east+20,north}}]),id),undefined);
 }
 assert.equal(new Set(originalSnakeIds).size,3);
});

test('authentic five skeleton miners and two zombie miners require their own server counters and IDs',()=>{
 assert.equal(originalMeleeIds.length,10);
 for(const id of originalMeleeIds){const kind=meleeSpecies(id);if(kind==='rock-snake')continue;
  const [east,north]=minerSpawns[id as keyof typeof minerSpawns],hp=kind==='skeleton-miner'?2:3;
  const actor={...living,id,at:{east,north},species:kind,remainingHits:hp};
  assert.equal(readOriginalSnake(snap([actor]),id)?.hits,hp);
  for(const wrong of [{...actor,species:'rock-snake'},{...actor,remainingHits:hp+1},{...actor,phase:'defeated'},{...actor,id:id+'/2'}])
   assert.equal(readOriginalSnake(snap([wrong]),id),undefined);
  assert.equal(readOriginalSnake(snap([{...actor,phase:'defeated',remainingHits:0}]),id)?.hits,0);
 }
 for(const {visual,pose} of Object.values(minerArt))for(const pin of [visual,pose]){
  const b=readFileSync(new URL('../../public'+pin.uri,import.meta.url));assert.equal(b.length,pin.bytes);
  assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);
 }
});

test('18 native snow-clumps share assets, duplicate actor fails closed, each independent of the other 17',()=>{
 const actors=Object.entries(snowGroupSpawns).map(([id,[east,north,species]])=>({...living,id,species,at:{east,north}}));
 const got=readOriginalCreatures(snap(actors));assert.equal(got.size,18);
 const rejected=readOriginalCreatures(snap([...actors,{...actors[5],species:'not-a-snow-clump'}]));
 assert.equal(rejected.size,17);assert.ok(![...rejected.keys()].includes(actors[5]!.id as any));
 for(const pin of [snowArt.visual,snowArt.pose,snowSiteVisual]){const b=readFileSync(new URL('../../public'+pin.uri,import.meta.url));assert.equal(b.length,pin.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);}
});
test('snow sources need authentic offered ID and reachable facing; no local ammunition prediction',()=>{
 const ids=Object.keys(snowSites),id=ids[0]!,[east,north,height]=snowSites[id as keyof typeof snowSites];assert.equal(ids.length,6);
 const state=readMineSnowState({snowCombat:{ammo:1,gatherSiteIds:[id]}});assert.ok(state);assert.equal(state.ammo,1);
 assert.equal(offeredSnowSite(state,{east,north:north-1,height,yaw:0}),id);
 for(const foot of [{east,north:north-2,height,yaw:0},{east,north:north-1,height:height+1,yaw:0},{east,north:north-1,height,yaw:Math.PI}])assert.equal(offeredSnowSite(state,foot),undefined);
 for(const invalid of [{ammo:-1,gatherSiteIds:[id]},{ammo:1,gatherSiteIds:[id,id]},{ammo:51,gatherSiteIds:[]},{ammo:0,gatherSiteIds:['__proto__']}])assert.equal(readMineSnowState({snowCombat:invalid}),undefined);
});

test('snow sight follows real finite eye to source even with the feet nearly over it',()=>{
 const id='mine1/snow/90-A-01',foot={east:-75.63,north:144.43,height:-91},ray=new Ray();
 const reach=originalSnowGatherRay(id,foot,ray);assert.ok(reach&&reach<2.44);
 const [east,north,height]=snowSites[id];
 assert.ok(ray.origin.clone().add(ray.direction.clone().mulScalar(reach!)).distance(new Vec3(east,height,-north))<1e-8);
 // Diagnostic case: the three real clumps had rebuilt at the old scoop
 // footprint; the source line can no longer promise an unobstructed offer.
 const blocker=new BoundingBox(new Vec3(-75.69,-90.7,-144.28),new Vec3(.32,.30,.32)),hit=new Vec3();
 assert.ok(blocker.intersectsRay(ray,hit));assert.ok(hit.distance(ray.origin)<reach!);
 const behind=new BoundingBox(new Vec3(east,height-1,-north),new Vec3(.2,.2,.2));
 assert.ok(behind.intersectsRay(ray,hit));assert.ok(hit.distance(ray.origin)>reach!);
 assert.equal(originalSnowGatherRay('not-a-source',foot,ray),undefined);
 assert.equal(originalSnowGatherRay(id,{...foot,east:foot.east+4},ray),undefined);
});
test('all four real original GLB root poses keep accepted creature world foot and heading',()=>{
 for(const spec of [pins.originalSnakePose,snowArt.pose,minerArt['skeleton-miner'].pose,minerArt['zombie-miner'].pose]){
  const source=JSON.parse(readFileSync(new URL('../../public'+spec.uri,import.meta.url),'utf8'));
  const rootName=source.frames.rest[0][0],childName=source.frames.rest[1][0];
  const root=new Entity(rootName),child=new Entity(childName);
  root.addChild(child);root.setPosition(-76.22732569318973,-91,-144.65203313876432);root.setEulerAngles(0,47,0);
  const accepted=root.getPosition().clone(),heading=root.getRotation().clone();
  for(const phase of [...Object.keys(source.frames),'rest']){
   const rows=source.frames[phase];applyOriginalCreaturePhase(root,rows);
   assert.ok(root.getPosition().distance(accepted)<1e-9,rootName+' '+phase);
   assert.ok(Math.abs(root.getRotation().dot(heading)-1)<1e-7,rootName+' '+phase);
   // Off-scene Entity.enabled incorporates hierarchy; check the recorded
   // local visibility bit, not a nonexistent test application's hierarchy.
   assert.equal((root as any)._enabled,rows[0][4]);
   assert.ok(child.getLocalScale().distance(new Vec3(...rows[1][3] as [number,number,number]))<1e-7);
  }
  root.destroy();
 }
});