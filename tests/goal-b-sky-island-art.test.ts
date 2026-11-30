import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Box3,Group,Mesh} from 'three';
import {mountSkyCity} from '../tools/voxel-tavern/town-blockout/sky-city';

test('sculpted island and crown preserve surveyed support, original collision and shared dream geometry',()=>{
 const old=mountSkyCity(new Group(),false),next=mountSkyCity(new Group(),true);
 old.show('full');next.show('full');
 try{
  const a=old.footModel()!,b=next.footModel()!;
  let samples=0;
  for(let x=-66;x<=66;x+=1.25)for(let z=-66;z<=66;z+=1.25){
   assert.equal(b.floorAt(x,z),a.floorAt(x,z));
   for(const y of [0,.42,1.4])assert.equal(b.obstructs(x,z,y,.28),a.obstructs(x,z,y,.28));
   samples++;
  }
  const roots=b.group.getObjectByName('sky-island-hanging-root-network') as Mesh;
  assert.ok(roots?.isMesh);const bounds=new Box3().setFromObject(roots);
  assert.ok(bounds.max.y< -10);assert.equal(roots.userData.support,false);
  const crown=b.group.getObjectByName('sky-city-broadleaf-crown-surface') as Mesh;
  assert.equal(crown.userData.leafCount,1280);
  const trunk=b.group.getObjectByName('sky-city-ancient-tree') as Mesh;
  assert.ok(trunk.isMesh);
  for(const mesh of [roots,crown,trunk]){
   for(const n of mesh.geometry.getAttribute('position').array)assert.ok(Number.isFinite(n));
  }
  const geometry=crown.geometry;
  b.dreamPresentation(true);assert.equal(crown.geometry,geometry);
  b.dreamPresentation(false);assert.equal(crown.geometry,geometry);
  assert.equal(old.footModel()!.group.getObjectByName('sky-island-hanging-root-network'),undefined);
  assert.ok(samples>10000);
  console.log('original vs art support/collision sample locations',samples);
 }finally{old.dispose();next.dispose();}
});
