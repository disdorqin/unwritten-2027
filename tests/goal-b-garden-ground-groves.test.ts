import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {Group,Mesh} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadFloatingGardenTreeAssets} from '../tools/voxel-tavern/town-blockout/alien-world/geometry/floating-garden-isles.ts';
import {buildGardenGroundGroves} from '../tools/voxel-tavern/town-blockout/goal-b-garden-ground-groves.ts';
import {buildGoalBFloatingGardenTerrain} from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-terrain.ts';
import {buildGoalBFloatingGardenDome} from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-dome.ts';
import {buildGoalBFloatingGardenScene} from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-scene.ts';
import {createGoalBFloatingGardenFlight} from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-flight.ts';
import {buildGoalBFloatingGardenSharedTerrainRooms} from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-rooms.ts';
const gltf=new GLTFLoader();
const loader={loadAsync:async(url:string)=>{const bytes=await readFile(new URL('../public'+url,import.meta.url));return gltf.parseAsync(Uint8Array.from(bytes).buffer,'');}} as unknown as GLTFLoader;

test('real ground groves preserve canonical dome path, tree geometry and all three LOD levels',async()=>{
 const terrain=buildGoalBFloatingGardenTerrain('alien-garden-dome');
 const dome=buildGoalBFloatingGardenDome({supportAt:terrain.supportAt,blocked:terrain.blocked});
 const source=new Group(),trees=await loadFloatingGardenTreeAssets(source,undefined,loader);
 const grove=await buildGardenGroundGroves({room:'dome',supportAt:terrain.supportAt,blocked:dome.blocked,route:dome.route,sources:trees});
 try{
  assert.ok(grove.placements.length>=30);
  for(const point of dome.route){const y=terrain.supportAt(point.east,point.north)!;assert.equal(grove.blocked(point.east,point.north,y),false);}
  for(const p of grove.placements){
   assert.equal(p.height,terrain.supportAt(p.east,p.north));
   const b=p.bounds;assert.equal(grove.blocked((b.minE+b.maxE)/2,(b.minN+b.maxN)/2,p.height),true);
  }
  const meshes=new Set();source.traverse(o=>{if((o as Mesh).isMesh)meshes.add((o as Mesh).geometry);});
  for(const child of grove.group.children){assert.equal((child as typeof trees[number]).levels.length,3);child.traverse(o=>{if((o as Mesh).isMesh)assert.ok(meshes.has((o as Mesh).geometry));});}
  console.log('dome trees',grove.placements.length,'route samples',dome.route.length);
 }finally{grove.dispose();dome.dispose();terrain.dispose();const gs=new Set<any>(),ms=new Set<any>();source.traverse(o=>{const m=o as Mesh;if(m.isMesh){gs.add(m.geometry);for(const v of Array.isArray(m.material)?m.material:[m.material])ms.add(v);}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}
});

test('real GA21 isle groves preserve exact normal glide and return corridor',async()=>{
 const terrain=buildGoalBFloatingGardenTerrain('alien-garden-isles');
 const scene=await buildGoalBFloatingGardenScene({supportAt:terrain.supportAt,blocked:terrain.blocked,loader});
 const grove=await buildGardenGroundGroves({room:'isles',supportAt:terrain.supportAt,blocked:scene.blocked,sources:scene.trees});
 const blocked=(e:number,n:number,y:number,r:number,h:number)=>scene.blocked(e,n,y,r,h)||grove.blocked(e,n,y,r,h);
 const flight=createGoalBFloatingGardenFlight({supportHeightAt:scene.supportHeightAt,landingHeightAt:scene.landingHeightAt,blocked,
  contains:({east,north})=>east>=.3&&north>=.3&&east<=511.7&&north<=511.7,
  sweep:(a,b,r,h)=>{const count=Math.max(1,Math.ceil(Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height)/.07));for(let i=1;i<=count;i++){const t=i/count;if(blocked(a.east+(b.east-a.east)*t,a.north+(b.north-a.north)*t,a.height+(b.height-a.height)*t,r,h))return 'grove-collision';}},
  recoveryAt:()=>({east:80,north:64,height:terrain.supportAt(80,64)!})});
 try{
  assert.ok(grove.placements.length>=30);
  const p=scene.islands.launch;const drop=p.height-terrain.supportAt(p.east+Math.sin(p.heading)*.7,p.north+Math.cos(p.heading)*.7)!;
  assert.ok(flight.launch({...p,drop,claimed:true,speed:15,pathClear:true}));
  let state=flight.snapshot()!,dive=false;
  for(let i=0;i<1200&&state.phase!=='landed';i++){dive ||=Math.hypot(state.east-380,state.north-360)<=11;state=flight.advance(1/60,{pitch:dive?-.45:0})!;}
  assert.equal(state.phase,'landed');assert.equal(state.recovered,false);assert.ok(Math.hypot(state.east-380,state.north-360)<=3.5);
  for(const [a,b] of [[[380,360],[400,340]],[[400,340],[400,70]],[[400,70],[80,70]],[[80,70],[80,64]]])for(let i=0;i<=Math.ceil(Math.hypot(b![0]!-a![0]!,b![1]!-a![1]!));i++){
   const t=i/Math.ceil(Math.hypot(b![0]!-a![0]!,b![1]!-a![1]!)),e=a![0]!+(b![0]!-a![0]!)*t,n=a![1]!+(b![1]!-a![1]!)*t;
   assert.equal(grove.blocked(e,n,terrain.supportAt(e,n)!),false);
  }
  console.log('isles trees',grove.placements.length,'glide error',Math.hypot(state.east-380,state.north-360));
 }finally{flight.dispose();grove.dispose();scene.dispose();terrain.dispose();}
});

test('opt-in existing canonical room adapter mounts both ecology layers with shared source and releases them',async()=>{
 const rooms=await buildGoalBFloatingGardenSharedTerrainRooms({loader,environmentArt:true});
 try{
  const dome=rooms.getRoom('alien-garden-dome')!,isles=rooms.getRoom('alien-garden-isles')!;
  assert.equal(dome.groveCount,68);assert.equal(isles.groveCount,69);
  assert.equal(rooms.authority,false);assert.equal(rooms.wireEnabled,false);
  const d=dome.group.getObjectByName('garden-dome-ground-groves')!,i=isles.group.getObjectByName('garden-isles-ground-groves')!;
  assert.equal(d.children.length,68);assert.equal(i.children.length,69);
  const sourceGeometry=new Set();isles.group.getObjectByName('ez-tree-4101')!.traverse(o=>{if((o as Mesh).isMesh)sourceGeometry.add((o as Mesh).geometry);});
  let shared=0;d.traverse(o=>{if((o as Mesh).isMesh&&sourceGeometry.has((o as Mesh).geometry))shared++;});
  assert.ok(shared>0,'dome consumes same owned source mesh');
  const p=d.children[0]!.position,y=rooms.terrain['alien-garden-dome'].supportAt(p.x,-p.z)!;
  assert.equal(dome.scene.blocked(p.x,-p.z,y),true,'new actual room collision sees tree base');
  assert.equal(dome.scene.blocked(64,64,rooms.terrain['alien-garden-dome'].supportAt(64,64)!),false);
 }finally{rooms.dispose();rooms.dispose();}
 assert.equal(rooms.getRoom('alien-garden-isles'),undefined);
});
