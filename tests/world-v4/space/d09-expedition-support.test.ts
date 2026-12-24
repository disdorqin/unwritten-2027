import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Expedition,d09ExpeditionFloor,d09ExpeditionBodyBlocked} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D09 original expedition near route: exact source geometry, closed hatch, open physical path into cabin, unresolved cockpit sill',async()=>{
 const [v,s,h]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read)]);
 let z=-6,count=0,blockedAt:unknown;const samples:{east:number;north:number;height:number}[]=[];
 for(let i=1;i<v.route.length;i++){
  const a=v.route[i-1]!,b=v.route[i]!,len=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(len/.075);
  for(let k=0;k<=n;k++){
   const east=a[0]+(b[0]-a[0])*k/n,north=a[1]+(b[1]-a[1])*k/n;
   const foot=d09ExpeditionFloor(v,s,east,north,z,.22,.28);
   assert(typeof foot==='number','support '+JSON.stringify({east,north,z,foot}));z=foot;
   if(d09ExpeditionBodyBlocked(v,h,20,{east,north,height:z,radius:.28,bodyHeight:1.8})){blockedAt={east,north,height:z};break;}
   samples.push({east,north,height:z});count++;
  }
  if(blockedAt)break;
 }
 assert(count>500);assert(samples.some(p=>p.north>=437.6),'original hatch and inside cabin must be physically clear');assert(blockedAt&&Number((blockedAt as {north:number}).north)>447,'record original narrow cockpit sill, not a false complete route');
 assert(d09ExpeditionBodyBlocked(v,h,0,{east:274,north:436.63,height:-5.94,radius:.28,bodyHeight:1.8}));
 assert(d09ExpeditionBodyBlocked(v,h,20,{east:275,north:440,height:-5.94,radius:.28,bodyHeight:1.8}));
 console.log('D09_EXPEDITION_SOURCE '+JSON.stringify({samples:count,first:samples[0],last:samples.at(-1),surfaces:v.surfaces.length,obstacles:v.obstacles.length,blockedAt,scope:'exact source through hatch, cockpit sill remains blocked; not mounted or gameplay'}));
});
