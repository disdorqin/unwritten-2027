import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {Box3,Group,Mesh} from 'three';
import {createLocalFlightPractice,gardenGlideGates} from '../tools/voxel-tavern/town-blockout/goal-b-local-exploration';
import {gardenArtNames,type GardenArtName,type GardenArtKit} from '../tools/voxel-tavern/town-blockout/goal-b-garden-art-kit.ts';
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
  const practice=createLocalFlightPractice(gardenGlideGates(p),true);practice.start(p);
  for(let i=0;i<1200&&state.phase!=='landed';i++){dive ||=Math.hypot(state.east-380,state.north-360)<=11;state=flight.advance(1/60,{pitch:dive?-.45:0})!;practice.update(state,1/60,state.phase!=='landed',state.recovered,state.touchdown==='soft'&&Math.hypot(state.east-380,state.north-360)<=3.5);}
  assert.equal(practice.snapshot().count,3);assert.equal(practice.snapshot().complete,true);
  assert.equal(state.phase,'landed');assert.equal(state.recovered,false);assert.ok(Math.hypot(state.east-380,state.north-360)<=3.5);
  for(const [a,b] of [[[380,360],[400,340]],[[400,340],[400,70]],[[400,70],[80,70]],[[80,70],[80,64]]])for(let i=0;i<=Math.ceil(Math.hypot(b![0]!-a![0]!,b![1]!-a![1]!));i++){
   const t=i/Math.ceil(Math.hypot(b![0]!-a![0]!,b![1]!-a![1]!)),e=a![0]!+(b![0]!-a![0]!)*t,n=a![1]!+(b![1]!-a![1]!)*t;
   assert.equal(grove.blocked(e,n,terrain.supportAt(e,n)!),false);
  }
  console.log('isles trees',grove.placements.length,'glide error',Math.hypot(state.east-380,state.north-360));
 }finally{flight.dispose();grove.dispose();scene.dispose();terrain.dispose();}
});

test('opt-in existing canonical room adapter mounts both ecology layers with shared source and releases them',async()=>{
 const models=new Map<GardenArtName,Group>();
 for(const name of gardenArtNames){
  const raw=Buffer.from(await readFile(new URL('../public/models/goal-world/B/garden/quaternius/'+name+'.glb.b64',import.meta.url),'utf8'),'base64');
  models.set(name,(await gltf.parseAsync(Uint8Array.from(raw).buffer,'')).scene);
 }
 const kit:GardenArtKit={models,dispose(){}};
 const rooms=await buildGoalBFloatingGardenSharedTerrainRooms({loader,environmentArt:true,gardenArtKit:kit});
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
  const art=dome.group.getObjectByName('garden-dome-ecology-art')!;
  assert.equal(art.children.length,14);
  assert.equal(art.getObjectByName('crystal-root-cc0-moss-bank')?.children.length,8);
  assert.ok((dome.group.getObjectByName('greenhouse-raised-bed-0') as Mesh).material!==undefined);
  assert.equal(dome.group.getObjectByName('greenhouse-specimen-0-0')?.visible,false);
  assert.equal(dome.group.getObjectByName('crystal-root-canopy-0')?.visible,false);
  assert.equal(dome.group.getObjectByName('crystal-root-main-limb-0')?.visible,true);
  assert.ok('anchors' in dome.scene && 'route' in dome.scene,'dome must expose its own anchors and route');
  const anchor=dome.scene.anchors.greenhouse;
  for(let k=0;k<6;k++)for(const side of ['north','south']){
   const bed=art.getObjectByName('garden-dome-bed-'+k+'-'+side)!;
   const b=new Box3().setFromObject(bed),x=anchor.east-17+k*6.8;
   assert.ok(b.min.x>=x-1.25&&b.max.x<=x+1.25);
   assert.ok(b.min.z>=-anchor.north+2-5.25&&b.max.z<=-anchor.north+2+5.25);
   assert.ok(b.min.y>=anchor.height+.97&&b.max.y<=anchor.height+2.3);
  }
  for(const p of dome.scene.route)assert.equal(dome.scene.blocked(p.east,p.north,p.height),false);
  for(const [room,domain] of [[dome,'alien-garden-dome'],[isles,'alien-garden-isles']] as const){
   const ground=rooms.terrain[domain],wet=room.group.getObjectByName('garden-'+(domain.endsWith('dome')?'dome':'isles')+'-wetland')!;
   const water=wet.getObjectByName('canonical-shallow-water-visual') as Mesh;
   assert.equal(water.userData.support,false);assert.equal(water.userData.collision,false);
   assert.ok(water.userData.maxDepth<.65);
   const verts=water.geometry.getAttribute('position');
   for(let k=0;k<verts.count;k++){
    const h=ground.supportAt(verts.getX(k),-verts.getZ(k))!;
    assert.ok(h<=water.userData.level+.001,'water vertices stay over real shallow basin');
   }
   for(const rock of wet.children.filter(o=>o.name.startsWith('wetland-rock-outcrop-'))){
    const b=new Box3().setFromObject(rock),p=b.getCenter(new (await import('three')).Vector3());
    assert.equal(room.scene.blocked(p.x,-p.z,ground.supportAt(p.x,-p.z)!),true);
   }
  }
  const crown=art.getObjectByName('crystal-root-existing-ez-tree-crown')!;
  assert.equal(crown.children.length,10);
  const r=dome.scene.anchors.crystalRootGarden,b=new Box3().setFromObject(crown);
  assert.ok(b.min.y>r.height+4);
  assert.ok(b.min.x>r.east-8&&b.max.x<r.east+8&&b.min.z>-r.north-8&&b.max.z<-r.north+8);
  let sourceDisposed=false;
  models.get('Houseplant_6')!.traverse(o=>{if((o as Mesh).isMesh)(o as Mesh).geometry.addEventListener('dispose',()=>{sourceDisposed=true;});});
  rooms.dispose();assert.equal(sourceDisposed,false,'caller-owned plants survive room dispose');
 }finally{rooms.dispose();rooms.dispose();const gs=new Set<any>(),ms=new Set<any>();models.forEach(m=>m.traverse(o=>{const p=o as Mesh;if(p.isMesh){gs.add(p.geometry);for(const mat of Array.isArray(p.material)?p.material:[p.material])ms.add(mat);}}));gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}
 assert.equal(rooms.getRoom('alien-garden-isles'),undefined);
});
