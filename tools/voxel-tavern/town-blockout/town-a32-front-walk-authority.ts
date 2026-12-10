import type {Group} from 'three';
import {readWalkGeometry,type Box} from './landmark-kit';
import {createNightBFrontFloorSupport} from './town-night-b-front-floor-support';
type Ground=(e:number,n:number)=>number|undefined;
/** Actual mounted floor/solid boxes, retaining the viewer's clearance. */
export function createA32FrontWalkAuthority(groups:readonly Group[],ground:Ground,bounds={minEast:270,maxEast:580,minNorth:290,maxNorth:680}){
 const cells=new Map<string,{floors:Box[];solids:Box[];support?:Ground}>(),cellSize=8;
 const relevant=(b:Box)=>b.max[0]!>=bounds.minEast&&b.min[0]!<=bounds.maxEast&&-b.min[2]!>=bounds.minNorth&&-b.max[2]!<=bounds.maxNorth;
 function add(b:Box,floor:boolean){
  if(!relevant(b))return;
  for(let e=Math.floor((b.min[0]!-.5)/cellSize);e<=Math.floor((b.max[0]!+.5)/cellSize);e++)
   for(let n=Math.floor((-b.max[2]!-.5)/cellSize);n<=Math.floor((-b.min[2]!+.5)/cellSize);n++){
    const k=e+','+n,c=cells.get(k)??{floors:[],solids:[]};if(!cells.has(k))cells.set(k,c);c.solids.push(b);if(floor)c.floors.push(b);
   }
 }
 for(const group of groups){const w=readWalkGeometry(group);w.floors.forEach(b=>add(b,true));w.colliders.forEach(b=>add(b,false));}
 const cell=(e:number,n:number)=>cells.get(Math.floor(e/cellSize)+','+Math.floor(n/cellSize));
 const fallback=createNightBFrontFloorSupport(ground,[]);
 return {supportAt(e:number,n:number){const c=cell(e,n);if(!c)return fallback(e,n);c.support??=createNightBFrontFloorSupport(ground,c.floors);return c.support(e,n);},
 // Exact elevated authored floors, not the terrain-relative .43m lookup.
 // The caller still checks body clearance and the per-step climb limit.
 supportNear(e:number,n:number,h:number,tolerance=.025){
  if(![e,n,h,tolerance].every(Number.isFinite)||tolerance<0||tolerance>.30)return undefined;
  let best:number|undefined;
  for(const b of cell(e,n)?.floors??[]){const top=b.max[1]!;
   if(Math.abs(top-h)<=tolerance&&Math.hypot(Math.max(0,b.min[0]!-e,e-b.max[0]!),Math.max(0,b.min[2]!+n,-n-b.max[2]!))<.27&&(best===undefined||Math.abs(top-h)<Math.abs(best-h)))best=top;
  }return best;
 },
 blocked(e:number,n:number,h:number,r=.27,body=1.8){
  if(![e,n,h,r,body].every(Number.isFinite)||r<0)return true;
  // Aircraft radius is 1.9m, not the walker .27m. Query every touched cell,
  // retaining exact body/box tests, including adjacent-cell obstacles.
  for(let x=Math.floor((e-r)/cellSize);x<=Math.floor((e+r)/cellSize);x++)
   for(let z=Math.floor((n-r)/cellSize);z<=Math.floor((n+r)/cellSize);z++)
    if((cells.get(x+','+z)?.solids??[]).some(b=>h+.025<b.max[1]!&&h+body-.025>b.min[1]!&&Math.hypot(Math.max(0,b.min[0]!-e,e-b.max[0]!),Math.max(0,b.min[2]!+n,-n-b.max[2]!))<r))return true;
  return false;
 }};
}
