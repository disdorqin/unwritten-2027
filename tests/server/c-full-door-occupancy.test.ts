import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadFullDoorCatalogue} from '../../src/server/c-full-door-catalogue';
import {doorSweepClear,buildDoorSweep} from '../../src/presence/candidate-door-occupancy';
import {createCFullPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';
test('exact frozen 25 C door leaves: continuous swept envelopes, source correction and occupancy fail closed',()=>{
 const f=createCFullPinnedJson('public/models'),catalogue=loadFullDoorCatalogue(f);
 const bad=new Map(f);bad.set('/models/world-v4/underground/runtime/c-full-closed-r2.door-states.json',Buffer.from('{}'));assert.throws(()=>loadFullDoorCatalogue(bad),/selection pin mismatch/);
 const rows=JSON.parse(f.get('/models/world-v4/underground/runtime/c-full-closed-r2.door-states.json')!.toString()).rows;
 const registry=JSON.parse(f.get('/models/world-v4/underground/runtime/c-full-closed-r2.registry.json')!.toString());
 let samples=0,occupied=0,clear=0,sourceCorrections=0;
 for(const row of rows){
  const d=catalogue.get(row.instanceId)!;
  const {min,max}=JSON.parse(f.get(registry.sharedAssets[row.assetId].collision.uri)!.toString()).colliders[0];
  assert(d.radius>1.27&&d.radius<1.6,JSON.stringify(d));assert(Math.abs(d.maxH-d.minH-(max[1]-min[1]))<1e-8);
  if(d.sourceOffset>.001)sourceCorrections++;
  if(row.worldHinge)assert(Math.hypot(row.worldHinge[0]-d.hinge[0],row.worldHinge[1]-d.hinge[1])<1e-6);
  const p={domainId:d.domainId,east:d.hinge[0],north:d.hinge[1],height:d.minH,radius:.27,bodyHeight:1.8,certified:true};
  assert(!doorSweepClear(d,{complete:false,occupants:[]}));
  assert(!doorSweepClear(d,{complete:true,occupants:[{...p,certified:false,east:9999}]}));
  assert(doorSweepClear(d,{complete:true,occupants:[{...p,domainId:'town'}]}));
  assert(doorSweepClear(d,{complete:true,occupants:[{...p,height:d.maxH+.01}]}));
  // Independent reconstruction from the original closed corners in world ENH.
  const t=row.poses.closed,a=2*Math.atan2(t.rotation[2],t.rotation[3]);
  for(const e of [min[0],max[0]])for(const n of [-max[2],-min[2]]){
   const x=t.position[0]+Math.cos(a)*e-Math.sin(a)*n-d.hinge[0],y=t.position[1]+Math.sin(a)*e+Math.cos(a)*n-d.hinge[1];
   for(let j=0;j<=180;j++){
    const v=d.angle*j/180,ex=d.hinge[0]+Math.cos(v)*x-Math.sin(v)*y,ny=d.hinge[1]+Math.sin(v)*x+Math.cos(v)*y;
    assert(Math.hypot(ex-d.hinge[0],ny-d.hinge[1])<=d.radius+1e-8);
    assert(!doorSweepClear(d,{complete:true,occupants:[{...p,east:ex,north:ny}]}));samples++;occupied++;
   }
  }
  for(let j=0;j<36;j++){
   const theta=j*Math.PI/18;
   const at=(r:number)=>({...p,east:p.east+r*Math.cos(theta),north:p.north+r*Math.sin(theta)});
   assert(!doorSweepClear(d,{complete:true,occupants:[at(d.radius+.27)]}));occupied++;
   assert(doorSweepClear(d,{complete:true,occupants:[at(d.radius+.28)]}));clear++;
  }
  assert.throws(()=>buildDoorSweep({...row,poses:{...row.poses,open:{...row.poses.open,position:[...row.poses.open.position.slice(0,2),row.poses.open.position[2]+1]}}},[min[0],-max[2],min[1]],[max[0],-min[2],max[1]]));
 }
 assert.equal(catalogue.size,25);assert.equal(sourceCorrections,1);
 console.log(JSON.stringify({doors:catalogue.size,samples,occupied,clear,sourceCorrections,authority:'none'}));
});
