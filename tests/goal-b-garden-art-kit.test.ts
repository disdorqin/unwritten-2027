import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Box3,Group,Mesh} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {gardenArtNames,buildGardenPlantBed,type GardenArtName,type GardenArtKit} from '../tools/voxel-tavern/town-blockout/goal-b-garden-art-kit.ts';
import {mountSkyCity} from '../tools/voxel-tavern/town-blockout/sky-city';
import {buildSkyResidenceArt} from '../tools/voxel-tavern/town-blockout/goal-b-sky-residence-art.ts';
test('independent garden art uses original GLB meshes within the existing two raised bed footprints',async()=>{
 const hashes=['b693392dc53c654d80c7b9f11a50264a1e64c1d2','8014c77f46a0533f9a9ae6a2bf2414b68c65ccf3','713258e45d30e51739d4180398dd87774fe82bf1','e377e7d25d9c32d8ff6f92ca993f869ac56ac8ac','b11c169e0495dba3fde7c60feca915aaed71ab1b','ebcb4bc4fc53cbea9e8c9bc450a7a7a5666bd507','fdbeff91de94e22631e68971e468d46ffac0e5f2','7bae5aa1bb89b5d7042e56e8ce052989404a95ca','53ec1171e25f8779f1f06aa945584194ba5578bf','fba0afaede43899bdedb71b767eb56c996e60284','4cc178d6dfa909475988f11df8bd2ede026eccb1','2bef6c9d4150b6763efed7e4e3df37a6fa192f17','a6011029a794b15c78827f281d5c755f4f7cde16','197cace1d0cf0f099981a1fa9e8a39e1e2e2d306','d940fbd5134c4f214bb5a646efad98a401271147'];
 const loader=new GLTFLoader(),models=new Map<GardenArtName,Group>();
 for(const [index,name] of gardenArtNames.entries()){
  const raw=Buffer.from(await readFile(new URL('../public/models/goal-world/B/garden/quaternius/'+name+'.glb.b64',import.meta.url),'utf8'),'base64');
  assert.equal(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),hashes[index]);
  models.set(name,(await loader.parseAsync(Uint8Array.from(raw).buffer,'')).scene);
 }
 const kit:GardenArtKit={models,dispose(){}};
 const geometry=new Set<unknown>();models.forEach(m=>m.traverse(o=>{if((o as Mesh).isMesh)geometry.add((o as Mesh).geometry);}));
 const beds=[buildGardenPlantBed(kit,36.3,-27,-1),buildGardenPlantBed(kit,41.7,-27,1)];
 const facade=buildSkyResidenceArt(kit);
 try{
  for(const [index,bed] of beds.entries()){
   const center=index===0?36.3:41.7;assert.equal(bed.roots.length,18);
   const b=new Box3().setFromObject(bed.group);
   assert.ok(b.min.x>=center-.75-1e-5&&b.max.x<=center+.75+1e-5,'within physical bed width');
   assert.ok(b.min.z>=-30&&b.max.z<=-24,'within physical bed length');
   assert.ok(b.min.y>=.74-1e-5&&b.max.y<=2.3,'rooted in soil, below the roof');
   for(const root of bed.roots)root.traverse(o=>{if((o as Mesh).isMesh)assert.ok(geometry.has((o as Mesh).geometry),'actual source mesh retained');});
   assert.equal(bed.canopy.leafCount,54);assert.ok(bed.canopy.mesh.geometry.getAttribute('position').count>1500);
   assert.ok(bed.roots.every(root=>root.userData.model!=='Plant_2'),'sparse twig candidate rejected as main vegetation');
  }
  const before=mountSkyCity(new Group()),after=mountSkyCity(new Group(),true,true,kit);
  before.show('full');after.show('full');
  const a=before.footModel()!,b=after.footModel()!;
  try{
   assert.ok(b.group.getObjectByName('garden-art-plant-bed--1'));
   assert.ok(b.group.getObjectByName('sky-residence-east1-art-sample'));
   for(let x=25;x<=45;x+=.5)for(let z=-31;z<=34;z+=.5)assert.equal(b.obstructs(x,z,0,.28),a.obstructs(x,z,0,.28));
   const source=kit.models.get('Houseplant_6')!;
   let disposed=0;source.traverse(o=>{if((o as Mesh).isMesh)(o as Mesh).geometry.addEventListener('dispose',()=>disposed++);});
   after.dispose();assert.equal(disposed,0,'caller-owned assets stay alive');
   const prewarm=mountSkyCity(new Group(),true,true,kit);
   for(let i=0;i<5;i++)prewarm.prepare();
   prewarm.dispose();assert.equal(disposed,0,'partial prewarm does not dispose caller assets');
  }finally{after.dispose();before.dispose();}
  assert.equal(facade.roots.length,9);
  const facadeBounds=new Box3().setFromObject(facade.group);
  assert.ok(facadeBounds.min.x>=26.5&&facadeBounds.max.x<=33.5);
  assert.ok(facadeBounds.min.z>=30.0&&facadeBounds.max.z<=30.31);
  for(const root of facade.roots)root.traverse(o=>{if((o as Mesh).isMesh)assert.ok(geometry.has((o as Mesh).geometry),'facade reuses real imported mesh');});
 }finally{
  facade.dispose();beds.forEach(b=>b.dispose());
  models.forEach(m=>m.traverse(o=>{const p=o as Mesh;if(p.isMesh){p.geometry.dispose();for(const mat of Array.isArray(p.material)?p.material:[p.material])mat.dispose();}}));
 }
});
