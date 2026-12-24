import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Expedition,d09ExpeditionFloor,d09ExpeditionBodyBlocked,d09ExpeditionSillContact} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D09 original expedition near route: exact source geometry, closed hatch, open and return via real low cockpit sill',async()=>{
 const [v,s,h]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read)]);
 let count=0,top=-Infinity;const samples:{east:number;north:number;height:number}[]=[];
 const route=(points:readonly (readonly [number,number,number])[],start:number)=>{
  let z=start;
  for(let i=1;i<points.length;i++){
   const a=points[i-1]!,b=points[i]!,len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(len/.075);
   for(let k=0;k<=n;k++){
    const east=a[0]+(b[0]-a[0])*k/n,north=a[1]+(b[1]-a[1])*k/n;
    const foot=d09ExpeditionFloor(v,s,east,north,z,.22,.28);
    assert(typeof foot==='number','support '+JSON.stringify({east,north,z,foot}));z=foot;
    assert(!d09ExpeditionBodyBlocked(v,h,20,{east,north,height:z,radius:.28,bodyHeight:1.8}),'body '+JSON.stringify({east,north,z}));
    samples.push({east,north,height:z});count++;top=Math.max(top,z);
   }
  }
  return z;
 };
 const forward=route(v.route,-6);const back=route([...v.route].reverse(),forward);
 assert(count>1100);
 assert(samples.some(p=>p.north>=448.53),'original cockpit endpoint must be physically clear');
 assert(Math.abs(back+6)<1e-8,'same surveyed path returns to original service floor');
 const e=274,n=447.43995904922485;
 const exact=d09ExpeditionSillContact(v,e,n,.28);
 assert(exact!==undefined&&Math.abs(exact-(-5.760177908632962))<1e-9);
 // Original unstepped body is still blocked, while the certified step uses
 // the actual clipped mesh edge. A small step budget remains denied.
 assert(d09ExpeditionBodyBlocked(v,h,20,{east:e,north:n,height:-5.858,radius:.28,bodyHeight:1.8}));
 assert.equal(d09ExpeditionFloor(v,s,e,n,-5.858,.03,.28),null);
 assert.equal(d09ExpeditionFloor(v,s,e+.2,n,-5.858,.22,.28),null);
 assert(!d09ExpeditionBodyBlocked(v,h,20,{east:e,north:n,height:exact,radius:.28,bodyHeight:1.8}));
 assert(d09ExpeditionBodyBlocked(v,h,0,{east:274,north:436.63,height:-5.94,radius:.28,bodyHeight:1.8}));
 assert(d09ExpeditionBodyBlocked(v,h,20,{east:275,north:440,height:-5.94,radius:.28,bodyHeight:1.8}));
 console.log('D09_EXPEDITION_SOURCE '+JSON.stringify({samples:count,first:samples[0],last:samples.at(-1),surfaces:v.surfaces.length,obstacles:v.obstacles.length,forward,back,top,scope:'exact source physical forward and reverse through real cockpit sill; no mounted gameplay'}));
});
