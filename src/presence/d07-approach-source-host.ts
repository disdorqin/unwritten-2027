/** Server-side counterpart to the native candidate source grid.
 * This verified geometry port is not a mounted guest or an admission policy.
 */
import {readVerifiedD07Candidate,isVerifiedD07Candidate,type D07VerifiedCandidate} from '../shared/world-v4/space/d07-verified-candidate.js';
import {d07ApproachFloor,d07ApproachBodyBlocked} from '../shared/world-v4/space/d07-approach-support.js';
import {d07JointSweepClear,type D07Body,type D07LeafPair} from '../shared/world-v4/space/d07-joint-geometry.js';
type Foot=Readonly<{east:number;north:number;height:number}>;
const good=(f:Foot)=>[f.east,f.north,f.height].every(Number.isFinite);
const sealed=Object.freeze({left:0,right:0});
const region=(p:Foot)=>Math.abs(p.height+6)<=.045&&p.north>=293.5&&p.north<=320&&Math.abs(p.east-256)<=4.3;
export async function prepareD07SourceHost(read:(name:string)=>Promise<ArrayBuffer>,readPair:()=>D07LeafPair|undefined){
 return createD07SourceHost(await readVerifiedD07Candidate(read),readPair);
}
export function createD07SourceHost(v:D07VerifiedCandidate,readPair:()=>D07LeafPair|undefined){
 if(!isVerifiedD07Candidate(v))throw Error('D07 host source not verified');
 const live=()=>readPair()??sealed;
 const stand=(p:Foot)=>{
  if(!good(p)||!region(p))return undefined;
  const h=d07ApproachFloor(p.east,p.north,p.height,.025,.28);
  if(h===undefined||h===null||d07ApproachBodyBlocked(v.support,v.parts,live(),{...p,height:h,radius:.28,bodyHeight:1.8}))return null;
  return {...p,height:h};
 };
 /** Only intercept actual candidate region. The original world policy still
  * owns every step outside it; false/undefined from that policy cannot grant a
  * candidate escape. Keep the original narrow .7 m motion ceiling. */
 function step(from:Foot,to:Foot,original:(from:Foot,to:Foot)=>Foot|undefined):Foot|null|undefined{
  if(!good(from)||!good(to))return null;
  if(!region(from)&&!region(to))return undefined;
  const length=Math.hypot(to.east-from.east,to.north-from.north,to.height-from.height);
  if(length>.7+1e-9)return null;
  const begin=stand(from);
  if(begin===null)return null;
  let p=begin??from;
  const count=Math.max(1,Math.ceil(length/.15));
  for(let i=1;i<=count;i++){
   const next={east:from.east+(to.east-from.east)*i/count,north:from.north+(to.north-from.north)*i/count,height:p.height};
   const s=stand(next);
   if(s===null)return null;
   if(s===undefined){
    const o=original(p,next);if(!o||!good(o))return null;p=o;
   }else p=s;
  }
  return Math.abs(p.height-to.height)<=.025?p:null;
 }
 return {stand,step,region,sweepClear:(before:D07LeafPair,after:D07LeafPair,bodies:readonly D07Body[])=>d07JointSweepClear(v.parts,before,after,bodies)};
}