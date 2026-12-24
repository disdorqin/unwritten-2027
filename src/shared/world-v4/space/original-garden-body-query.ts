import {createOriginalGardenIsleQuery,type OriginalGardenIsleProfile} from './original-garden-isle-query.js';
type Bounds=Readonly<{minE:number;maxE:number;minN:number;maxN:number;minY:number;maxY:number}>;
type Props=Readonly<{east:number;north:number;halfEast:number;halfNorth:number;minY:number;maxY:number}>;
type Gate=Readonly<{north:number;height:number;posts:readonly Readonly<{east:number;north:number}>[]}>;
export type OriginalGardenBodies=Readonly<{
 grove:readonly Bounds[];wetland:readonly Bounds[];props?:readonly Props[];floating?:OriginalGardenIsleProfile;returnGate?:Gate;
}>;
/** Exact original Garden body/support composition. No player, region or
 * world-route permission is performed here. */
export function createOriginalGardenBodyQuery(data:OriginalGardenBodies,ground:(east:number,north:number)=>number|undefined){
 const floating=data.floating?createOriginalGardenIsleQuery(data.floating,ground):undefined;
 const boxes=[...data.grove,...data.wetland],gate=data.returnGate;
 function blocked(e:number,n:number,feet:number,r=.28,h=1.8){
  if(![e,n,feet,r,h].every(Number.isFinite)||r<0||h<=0||ground(e,n)===undefined)return true;
  if(floating?.blocked(e,n,feet,h,r))return true;
  if(gate&&Math.abs(n-gate.north)<=.48&&Math.abs(feet-gate.height)<h+2.35&&gate.posts.some(p=>Math.hypot(e-p.east,n-p.north)<=.22+r))return true;
  if(data.props?.some(b=>Math.abs(e-b.east)<=b.halfEast+r&&Math.abs(n-b.north)<=b.halfNorth+r&&feet<b.maxY&&feet+h>b.minY))return true;
  return boxes.some(b=>e>=b.minE-r&&e<=b.maxE+r&&n>=b.minN-r&&n<=b.maxN+r&&feet<b.maxY&&feet+h>b.minY);
 }
 return {blocked,aboveGround:(e:number,n:number)=>floating?.supportAt(e,n)?.height,
  footSurface(e:number,n:number,feet:number){
   const island=floating?.surfaceAt(e,n,feet);if(island)return island.height;
   const h=ground(e,n);return h!==undefined&&Math.abs(h-feet)<=.55?h:undefined;
  }};
}
