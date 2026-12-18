import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
const domain='underground/mine';
export type P={east:number;north:number;height:number};
export async function surveyOriginalMineRoutes(additional:Readonly<Record<string,P>>={}){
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
  const localBounds=[...bed.sourceGridSurfaces.values(),...mine.sourceGridSurfaces.values()].flatMap(({bounds:b})=>
    [b.west,b.east].flatMap(e=>[b.south,b.north].map(n=>room.toLocal(e,n))));
  const imin=Math.floor(Math.min(...localBounds.map(p=>p.x))/step)-1,imax=Math.ceil(Math.max(...localBounds.map(p=>p.x))/step)+1;
  const jmin=Math.floor(Math.min(...localBounds.map(p=>p.z))/step)-1,jmax=Math.ceil(Math.max(...localBounds.map(p=>p.z))/step)+1;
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
    const a=i+di,b=j+dj,k=key(a,b);if(a<imin||a>imax||b<jmin||b>jmax||parents.has(k))continue;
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
  const targets={camp:mine.camp.expectedRecovery,pickaxe:room.toWorld(px,pz,py),ore:{east:-51.62451820231772,north:165.6096825047161,height:-91},waterline:originalWaterlineSite.stand,crystalWinch:{east:14.078987416697142,north:158.9813611666861,height:-91},secondShaft:firstMineDownFoot,...additional};
  const rows=Object.entries(targets).map(([name,target])=>{
   let best:{distance:number;cell:string;point:P}|undefined;
   for(const [i,j] of q){const p=foot(i,j)!;const d=Math.hypot(p.east-target.east,p.north-target.north,p.height-target.height);if(!best||d<best.distance)best={distance:d,cell:key(i,j),point:p};}
   const chain:P[]=[];for(let k=best!.cell as string|undefined;k!==undefined;k=parents.get(k)){const [i,j]=k.split(':').map(Number);chain.push(foot(i,j)!);}
   return {name,closestMetres:best!.distance,closest:best!.point,chain:chain.reverse(),target};
  });
  return {rows,step,reachable:q.length,support,mine,release:()=>release.forEach(fn=>fn())};
 }catch(error){release.forEach(fn=>fn());throw error;}
}
/** Preserve each direction change. Never shortcut a surveyed corner. */
export function compactSurveyChain(chain:P[]):P[]{
 if(chain.length<2)return chain.slice();
 const out=[chain[0]!];
 const direction=(a:P,b:P)=>Math.atan2(b.east-a.east,b.north-a.north);
 for(let i=1;i<chain.length-1;i++){
  const a=direction(chain[i-1]!,chain[i]!),b=direction(chain[i]!,chain[i+1]!);
  if(Math.abs(Math.sin((a-b)/2))>1e-5||Math.hypot(chain[i]!.east-out.at(-1)!.east,chain[i]!.north-out.at(-1)!.north)>=2)out.push(chain[i]!);
 }
 out.push(chain.at(-1)!);return out;
}
