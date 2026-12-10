import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {exactPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';
import {createOriginalReturnRoom,originalReturnRoomPin,verifyOriginalReturnRoom} from '../../src/client/engine/physics/original-return-room';
import {loadOriginalFirstBed} from '../../src/client/engine/world/original-first-bed-intake';
import {loadOriginalLowerReturn} from '../../src/client/engine/world/original-lower-return-intake';
import {firstFallBed} from '../../src/client/engine/world/first-fall-landing';
import {firstMineDownFoot} from '../../src/shared/underground-second-mine-presence-domain';
import {originalWaterlineSite} from '../../src/client/engine/world/original-workface-ore';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {spec} from '../../src/client/engine/physics/original-mine-return-link';
import {createUndergroundMineLayout} from '../../src/shared/underground-mine-layout';
import {resolveUndergroundCampPickaxeSite} from '../../src/shared/underground-camp-pickaxe';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
const domain='underground/mine';
type P={east:number;north:number;height:number};
test('survey the mounted original first-mine physical network from the first bed, retaining exact V/S policy',async()=>{
 const http=await createWestCraterStatic('public/models');
 const raw=exactPinnedJson(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'),originalReturnRoomPin.sha256,originalReturnRoomPin.bytes);
 const get=async(u:string)=>{const path=u.split('?')[0]!;if(path.endsWith('/room-policy.json'))return Uint8Array.from(raw).buffer;const a=await http.read(path);assert(a,path);return Uint8Array.from(a.bytes).buffer;};
 const room=createOriginalReturnRoom(await verifyOriginalReturnRoom(Uint8Array.from(raw).buffer));
 const signal=new AbortController().signal,bed=await loadOriginalFirstBed(signal,get),mine=await loadOriginalLowerReturn(signal,[...bed.sourceGridSurfaces.values()][0]!,get);
 const support=new SupportIndex(),release=[...bed.sourceGridSurfaces.values(),...mine.sourceGridSurfaces.values()].map(p=>support.registerSurface(p));
 try{
  // Offset the survey lattice from exact 0.2 m authored mask boundaries;
  // a player is not constrained to those boundaries. No S cells are added.
  const step=.2,offset=.033,key=(i:number,j:number)=>i+':'+j;
  const cache=new Map<string,P|null>();
  const foot=(i:number,j:number):P|null=>{
   const k=key(i,j);if(cache.has(k))return cache.get(k)!;
   const p=room.toWorld(i*step+offset,j*step+offset,-91);
   const hit=support.query({east:p.east,north:p.north,heightH:-89,maxDrop:4,domainId:domain});
   let value:P|null=null;
   if(hit){const q={...p,height:hit.topH};const low=mine.camp.usesOriginalLow(q,q),h=support.queryAuthoredWalk({east:q.east,north:q.north,standH:q.height,radius:.27,maxStep:.43,domainId:domain});
    if(h!==null&&!support.bodyBlocked({east:q.east,north:q.north,standH:q.height,radius:.27,bodyHeight:low?1.1:1.8,domainId:domain}))value=q;}
   cache.set(k,value);return value;
  };
  const src=room.toLocal(firstFallBed.east,firstFallBed.north),i0=Math.round(src.x/step),j0=Math.round(src.z/step);
  assert(foot(i0,j0),'first bed not supported');
  const q:[number,number][]=[[i0,j0]],parents=new Map<string,string|undefined>([[key(i0,j0),undefined]]);
  for(let at=0;at<q.length;at++){
   const [i,j]=q[at]!,from=foot(i,j)!;
   for(const [di,dj] of [[0,1],[1,0],[0,-1],[-1,0]]){
    const a=i+di,b=j+dj,k=key(a,b);if(a<-80||a>100||b<0||b>700||parents.has(k))continue;
    const p=foot(a,b);if(!p||Math.abs(p.height-from.height)>.43)continue;
    let clear=true;
    for(let k=1;k<8;k++){
     const t=k/8,mid={east:from.east+(p.east-from.east)*t,north:from.north+(p.north-from.north)*t,standH:from.height+(p.height-from.height)*t};
     const h=support.queryAuthoredWalk({...mid,radius:.27,maxStep:.43,domainId:domain});
     if(h===null||support.bodyBlocked({...mid,standH:h??mid.standH,radius:.27,bodyHeight:mine.camp.usesOriginalLow(from,p)?1.1:1.8,domainId:domain})){clear=false;break;}
    }
    if(!clear)continue;
    parents.set(k,key(i,j));q.push([a,b]);
   }
  }
  const pick=resolveUndergroundCampPickaxeSite(createUndergroundMineLayout(spec),spec.camp);assert(pick);
  const [px,py,pz]=pick.approach;
  const targets={camp:mine.camp.expectedRecovery,pickaxe:room.toWorld(px,pz,py),ore:{east:-51.62451820231772,north:165.6096825047161,height:-91},waterline:originalWaterlineSite.stand,crystalWinch:{east:14.078987416697142,north:158.9813611666861,height:-91},secondShaft:firstMineDownFoot};
  const rows=Object.entries(targets).map(([name,target])=>{
   let best:{distance:number;cell:string;point:P}|undefined;
   for(const [i,j] of q){const p=foot(i,j)!;const d=Math.hypot(p.east-target.east,p.north-target.north,p.height-target.height);if(!best||d<best.distance)best={distance:d,cell:key(i,j),point:p};}
   const chain:P[]=[];for(let k=best!.cell as string|undefined;k!==undefined;k=parents.get(k)){const [i,j]=k.split(':').map(Number);chain.push(foot(i,j)!);}
   return {name,closestMetres:best!.distance,closest:best!.point,chain:chain.reverse(),target};
  });
  console.log('U_ORIGINAL_MINE_ROUTE_SURVEY '+JSON.stringify({gridStep:step,reachable:q.length,targets:rows.map(({name,closestMetres,closest,chain})=>({name,closestMetres,closest,steps:chain.length}))}));
  for(const row of rows)assert(row.closestMetres<.2,row.name+' approach unreachable on source grid');
  const sim=new LocalWalkSim(firstFallBed,support);sim.setDomainId(domain);sim.bindMinePosture(mine.camp.usesOriginalLow);
  let walked=0;
  for(const row of rows)for(const target of [...row.chain.slice(1),...row.chain.slice(0,-1).reverse()]){
   for(let i=0;i<30;i++){const p=sim.pose,e=target.east-p.east,n=target.north-p.north,d=Math.hypot(e,n);if(d<.003)break;
    const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const next=sim.update(1/60,{forward:n/d*m,right:e/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    walked+=Math.hypot(next.east-p.east,next.north-p.north);assert(next.grounded);assert.equal(sim.blockedCount,0,JSON.stringify({target,next}));}
   assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.003);
  }
  console.log('U_ORIGINAL_MINE_ROUTE_REPLAY '+JSON.stringify({walked,blocked:sim.blockedCount,roundTrips:rows.length,scope:'isolated actual source providers; no inventory, network or browser claim'}));
 }finally{release.forEach(fn=>fn());}
});
