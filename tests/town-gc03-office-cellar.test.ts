import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Raycaster,Vector3} from 'three';
import {buildTownOfficeLandmark} from '../tools/voxel-tavern/town-blockout/landmark-town-office';
import {readWalkGeometry} from '../tools/voxel-tavern/town-blockout/landmark-kit';
import {createTerrainGrid,layout} from '../tools/voxel-tavern/town-blockout/terrain';
import {townOfficeCellar as c,cellarToWorld as world,officeCellarSteps} from '../src/shared/town-office-cellar';
test('real office floor opens into a furnished cellar and twelve accessible treads',()=>{
 const grid=createTerrainGrid(),plot=layout.plots.find(p=>p.id==='town-office')!,office=buildTownOfficeLandmark(plot);
 office.position.set(plot.origin[0],plot.origin[2],-plot.origin[1]);office.updateMatrixWorld(true);
 const walk=readWalkGeometry(office),ray=new Raycaster();
 assert.equal(office.userData.cellar.steps,12);
 assert.equal(grid.groundHeightAt(196,231),Math.fround(8.68));
 assert.ok(grid.groundHeightAt(190,218)>11.9,'outside doorstep unchanged');
 const steps=officeCellarSteps();
 for(const s of steps){
  const p=world({x:s.x,y:s.top,z:s.z});
  ray.set(new Vector3(p.east,p.height+.08,-p.north),new Vector3(0,-1,0));ray.near=0;ray.far=.18;
  const hit=ray.intersectObject(office,true)[0];
  assert.ok(hit&&Math.abs(hit.point.y-p.height)<.004,'real tread '+JSON.stringify(s));
 }
 const support=(p:{east:number;north:number},prior:number)=>{
  const overlap=(b:{min:number[];max:number[]})=>Math.hypot(Math.max(0,b.min[0]!-p.east,p.east-b.max[0]!),Math.max(0,b.min[2]!+p.north,-p.north-b.max[2]!))<.27;
  let h=grid.heightAt(p.east,p.north);
  for(const f of walk.floors)if(overlap(f)&&f.max[1]!<=prior+.43)h=Math.max(h,f.max[1]!);
  assert.ok(Math.abs(h-prior)<=.43001,'step delta '+JSON.stringify({p,h,prior}));
  const hits=[...walk.colliders,...walk.floors].filter(b=>overlap(b)&&h+.025<b.max[1]!&&h+1.775>b.min[1]!);
  assert.equal(hits.length,0,'blocked '+JSON.stringify({p,h,hits}));
  return h;
 };
 const path=[c.guide,{x:6.3,y:.36,z:-6.8},{x:c.stair.x,y:.36,z:-6.8},{x:c.stair.x,y:-3,z:-1.9},{x:6.25,y:-3,z:-1.9},{x:6.25,y:-3,z:-5.3},c.stand].map(world);
 let h=path[0]!.height,count=0;
 for(const route of [path,[...path].reverse()]){
  for(let i=1;i<route.length;i++){
   const a=route[i-1]!,b=route[i]!,n=Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.035);
   for(let j=1;j<=n;j++){
    const t=j/n,p={east:a.east+(b.east-a.east)*t,north:a.north+(b.north-a.north)*t};h=support(p,h);count++;
   }
  }
  assert.ok(Math.abs(h-route.at(-1)!.height)<.01);
 }
 console.log('office cellar physical route samples',count);
});
