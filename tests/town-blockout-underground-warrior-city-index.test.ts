import test from 'node:test';
import assert from 'node:assert/strict';
import {InstancedMesh} from 'three';
import {createWarriorCityCandidate} from '../tools/voxel-tavern/town-blockout/underground-warrior-city-candidate.js';
import {createStaticFootIndex} from '../tools/voxel-tavern/town-blockout/town-c-static-foot-index.js';
import {warriorCityShellPieces} from '../tools/voxel-tavern/town-blockout/underground-warrior-city-shell.js';
import {kaykitShellReplaces} from '../tools/voxel-tavern/town-blockout/goal-a-kaykit-tavern-art.js';
test('city retains every physical instance and indexed clearance equals exhaustive boxes',()=>{
 const city=createWarriorCityCandidate(),shell=city.shell;
 try{
  const ca02Count=city.ca02MarketProps.kind==='ready'?city.ca02MarketProps.group.children.reduce((count,mesh)=>count+(mesh instanceof InstancedMesh?mesh.count:0),0):0;
  // Original 34 shell render boxes were intentionally replaced with 19
  // sourced furniture instances; preserve every canonical physical box.
  const replaced=warriorCityShellPieces.filter(kaykitShellReplaces);
  const furniture=shell.group.getObjectByName('goal-a/kaykit-tavern-furniture');assert.ok(furniture);
  let furnitureCount=0;furniture.traverse(o=>{if(o instanceof InstancedMesh)furnitureCount+=o.count});
  assert.equal(replaced.length,34);assert.equal(furnitureCount,19);
  assert.equal(shell.solids.length,4199);
  assert.ok(replaced.filter(p=>p.solid).every(p=>shell.solids.includes(p)));
  assert.equal(city.instancedPieces,17298+city.ca01Arch.count+ca02Count-replaced.length+furnitureCount);assert.equal(shell.count,7620);
  const boxes=[...city.colliders,...shell.solids.map(p=>({min:[p.e-p.w/2,p.y-p.h/2,-p.n-p.d/2],max:[p.e+p.w/2,p.y+p.h/2,-p.n+p.d/2]}))];
  const index=createStaticFootIndex(boxes);
  let worst=0;
  for(let i=0;i<3500;i++){
   const e=.3+(i*17.177%179.4),n=-29.7+(i*23.311%59.4),y=i%7===0?7.12:0,r=.27;
   const brute=boxes.some(b=>b.max[1]>y+.025&&b.min[1]<y+1.8&&Math.hypot(Math.max(0,b.min[0]-e,e-b.max[0]),Math.max(0,b.min[2]+n,-n-b.max[2]))<r);
   assert.equal(index.blocks(e,n,y,r),brute,'point '+i);
   assert.equal(city.canStand(e,n,y,r),!brute,'city '+i);
   worst=Math.max(worst,index.candidates(e,n,r).size);
  }
  assert.ok(worst<boxes.length*.12,'index did not narrow broad phase');
  for(let e=1;e<179;e+=.25)assert.ok(city.canStand(e,0));
 }finally{city.dispose()}
});
