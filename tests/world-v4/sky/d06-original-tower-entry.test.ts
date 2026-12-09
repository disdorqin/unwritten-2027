import assert from 'node:assert/strict';import {test} from 'node:test';import {Group} from 'three';
import {mountSkyCity} from '../../../tools/voxel-tavern/town-blockout/sky-city';
import {createMountedPresenceSky} from '../../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
test('original tower S1 foot to the D03 original landing lane in both directions',()=>{
 const city=mountSkyCity(new Group()),host=createMountedPresenceSky();
 try{
  city.show('full');const m=city.footModel()!,p=host.orbitalApproach()!;
  assert.deepEqual(p,{east:0,north:34.65,height:763.8});
  let foot={x:p.east,y:p.height-750,z:-p.north},steps=0,metres=0;
  const waypoints=m.towerRoute.map(([x,,z])=>[x,z] as const).reverse().concat([[0,-25],[-14,-11],[-14,37]]);
  const out=[];
  for(const direction of [waypoints,[...waypoints.slice(0,-1)].reverse().concat([[0,-34.65]])]){
   for(const [x,z] of direction){
    const a=foot,d=Math.hypot(x-a.x,z-a.z),n=Math.max(1,Math.ceil(d/.22));
    for(let i=1;i<=n;i++){const f=m.step(foot,a.x+(x-a.x)*i/n,a.z+(z-a.z)*i/n);assert(f,JSON.stringify({foot,x,z,i}));metres+=Math.hypot(f.x-foot.x,f.y-foot.y,f.z-foot.z);foot=f;steps++;}
    out.push([foot.x,-foot.z,750+foot.y]);
   }
   if(direction===waypoints)assert.deepEqual([foot.x,-foot.z,750+foot.y],[-14,-37,750]);
  }
  assert(host.atOrbitalApproach({east:foot.x,north:-foot.z,height:foot.y+750}));
  const [gx,,gz]=m.gate;assert.equal(m.step(foot,gx,gz),undefined);
  console.log('D06_TOWER_ENTRY '+JSON.stringify({starportS1:p,joinD03ENH:[-14,-37,750],steps,metres,worldWaypointsENH:out,lockedOriginalGatePreserved:true,candidateOnly:true,mountAllowed:false,scope:'original host route only; new D03 bridge and first-piece geometry separate proofs'}));
 }finally{city.dispose();host.dispose();}
});
