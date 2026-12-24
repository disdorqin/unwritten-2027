import type {Ramp} from './landmark-kit';
import {sampleCastleIceSlide,castleIceSlideProfile} from './ice-palace-slide';
const trackX=sampleCastleIceSlide(0).x;

type Foot={east:number;north:number;height:number};
/** Lease only the eight actual slide ramps from the original castle, not
 * the entire palace's other slopes or a broad approximate plane. */
export function originalIceSlideWalkSurface(ramps:readonly Ramp[],[east,north,height]:readonly [number,number,number]){
 const nearly=(a:number,b:number)=>Math.abs(a-b)<1e-6;
 const exact=castleIceSlideProfile.slice(1).flatMap(([z,h],i)=>{
  const [z0,h0]=castleIceSlideProfile[i]!;
  if(h===h0)return [];
  return ramps.filter(r=>r.axis==='z'&&r.ascending===-1&&nearly(r.min[0]!,east+trackX-.88)&&nearly(r.max[0]!,east+trackX+.88)&&
    nearly(r.min[2]!,-north+z0)&&nearly(r.max[2]!,-north+z)&&nearly(r.max[1]!,height+h0)&&nearly(r.min[1]!,height+h));
 });
 if(exact.length!==8||new Set(exact).size!==8)return ()=>false;
 const west=exact[0]!.min[0]!,eastEdge=exact[0]!.max[0]!;
 return (p:Foot,tolerance:number)=>{
  if(p.east<west||p.east>eastEdge)return false;
  const z=-p.north;
  return exact.some(r=>z>=r.min[2]!-1e-7&&z<=r.max[2]!+1e-7&&
    Math.abs(p.height-(r.max[1]!+(r.min[1]!-r.max[1]!)*(z-r.min[2]!)/(r.max[2]!-r.min[2]!)))<=tolerance);
 };
}
