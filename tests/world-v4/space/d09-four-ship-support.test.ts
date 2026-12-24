import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {d09ExpeditionFloor,d09ExpeditionBodyBlocked,d09ExpeditionSillContact,readVerifiedD09Ship} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {d09HatchPose,d09Ships,readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('Three separate pinned near-ship sources traverse original cockpit routes both ways without weakening hatch barriers',async()=>{
 const [s,h]=await Promise.all([readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read)]);
 for(const ship of d09Ships.filter(x=>x!=='expedition')){
  const v=await readVerifiedD09Ship(ship,read);assert.equal(v.ship,ship);assert.equal(v.placements.length,22);assert.equal(v.meshPins.length,20);assert.equal(v.resources.length,15);
  let count=0,top=-Infinity;
  const route=(points:readonly (readonly [number,number,number])[],start:number)=>{
   let z=start;
   for(let i=1;i<points.length;i++){
    const a=points[i-1]!,b=points[i]!,len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(len/.075);
    for(let k=0;k<=n;k++){
     const east=a[0]+(b[0]-a[0])*k/n,north=a[1]+(b[1]-a[1])*k/n;
     const foot=d09ExpeditionFloor(v,s,east,north,z,.22,.28);
     assert(typeof foot==='number',ship+' support '+JSON.stringify({east,north,z,foot}));z=foot;
     assert(!d09ExpeditionBodyBlocked(v,h,20,{east,north,height:z,radius:.28,bodyHeight:1.8}),ship+' body '+JSON.stringify({east,north,z}));
     count++;top=Math.max(top,z);
    }
   }
   return z;
  };
  const forward=route(v.route,-6),back=route([...v.route].reverse(),forward);
  assert(count>1100);assert(Math.abs(back+6)<1e-8);
  const e=v.centerE,n=447.43995904922485,exact=d09ExpeditionSillContact(v,e,n,.28);
  assert(exact!==undefined&&Math.abs(exact-(-5.760177908632962))<1e-8);
  assert(d09ExpeditionBodyBlocked(v,h,20,{east:e,north:n,height:-5.858,radius:.28,bodyHeight:1.8}));
  assert.equal(d09ExpeditionFloor(v,s,e,n,-5.858,.03,.28),null);
  assert.equal(d09ExpeditionFloor(v,s,e+.2,n,-5.858,.22,.28),null);
  const plane=d09HatchPose(ship,0).leaf.position[1];
  assert(d09ExpeditionBodyBlocked(v,h,0,{east:e,north:plane,height:-5.94,radius:.28,bodyHeight:1.8}),ship+' closed leaf must block');
  for(const other of d09Ships.filter(x=>x!==ship)){
   const p=d09HatchPose(other,0).leaf.position;
   assert(d09ExpeditionBodyBlocked(v,h,20,{east:p[0]+.85,north:p[1],height:-5.94,radius:.28,bodyHeight:1.8}),ship+' does not open '+other);
  }
  console.log('D09_SHIP_SOURCE '+JSON.stringify({ship,points:count,forward,back,top,endpoint:v.route.at(-1),scope:'source only; no mounted gameplay, no new permission'}));
 }
});
