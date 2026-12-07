import type {Group} from 'three';
import {readWalkGeometry,type Box} from './landmark-kit';
import {supportFootprintOverlaps} from './town-a-r30-oriented-support';
import {westPresenceBounds,westPresenceEastOrigin} from '../../../src/shared/za22-west-domain';
import {ar30HistoricSupport,type AR30SurfaceAssembly} from './town-a-r30-unified-surface-host';
import type {mountWestCraterRoad} from './town-za22-crater-road';
type Foot=Readonly<{east:number;north:number;height:number}>;
type Road=ReturnType<typeof mountWestCraterRoad>;
/** The west walker consumes exactly one road capability: fence collision.
 * Narrowing to Pick keeps the production road (full WestCraterRoad) valid
 * while public tests construct a type-correct minimal fixture — no casts. */
type RoadFence=Pick<Road,'fenceBlocks'>;
/** Canonical west carrier, final collision arrays and actual historic deck.
 * Uses the viewer's step/clearance rules. No fallback to invisible terrain. */
export function createMountedPresenceWestWalk(options:Readonly<{
 road:RoadFence; groups:readonly Group[]; assembly:AR30SurfaceAssembly;
 readyAt:(e:number,n:number)=>boolean; groundAt:(e:number,n:number)=>number|undefined;
}>){
 const radius=.27,body=1.8,cellSize=8;
 type Geometry=ReturnType<typeof readWalkGeometry>;
 const cells=new Map<string,Geometry>();
 const empty:Geometry={floors:[],colliders:[],ramps:[]};
 for(const g of options.groups){
  const geometry=readWalkGeometry(g);
  for(const kind of ['floors','colliders','ramps'] as const){
   for(const b of geometry[kind]){
    for(let e=Math.floor((b.min[0]-radius)/cellSize);e<=Math.floor((b.max[0]+radius)/cellSize);e++)
    for(let n=Math.floor((-b.max[2]-radius)/cellSize);n<=Math.floor((-b.min[2]+radius)/cellSize);n++){
     const key=e+','+n,c=cells.get(key)??{floors:[],colliders:[],ramps:[]};
     if(!cells.has(key))cells.set(key,c);
     if(kind==='ramps')c.ramps.push(b as Geometry['ramps'][number]);
     else c[kind].push(b);
    }
   }
  }
 }
 function floorAt(p:Foot,previousHeight=p.height){
  const {east:e,north:n}=p;
  if(![e,n,p.height,previousHeight].every(Number.isFinite)||e<westPresenceEastOrigin+radius||e>0||
     n<1||n>westPresenceBounds.depth-radius)return;
  if(![[e,n],[e-radius,n],[Math.min(0,e+radius),n],[e,n-radius],[e,n+radius]]
      .every(([x,z])=>options.readyAt(x!,z!)))return;
  const base=options.groundAt(e,n);
  if(base===undefined||!Number.isFinite(base))return;
  const geometry=cells.get(Math.floor(e/cellSize)+','+Math.floor(n/cellSize))??empty;
  const limit=previousHeight+.43;
  let h=Math.max(base,ar30HistoricSupport(options.assembly,e,n,limit)??-Infinity);
  const overlaps=(b:Box)=>supportFootprintOverlaps(e,n,b,radius);
  for(const b of geometry.floors)if(b.max[1]<=limit&&overlaps(b))h=Math.max(h,b.max[1]);
  for(const b of geometry.colliders)if(b.max[1]<=previousHeight+.025&&overlaps(b))h=Math.max(h,b.max[1]);
  for(const b of geometry.ramps){
   const z=-n;if(e<b.min[0]||e>b.max[0]||z<b.min[2]||z>b.max[2])continue;
   const axis=b.axis==='x'?0:2,span=b.max[axis]-b.min[axis];
   if(span<=0)continue;
   const f=((axis===0?e:z)-b.min[axis])/span;
   const top=b.min[1]+(b.max[1]-b.min[1])*(b.ascending>0?f:1-f);
   if(top<=limit)h=Math.max(h,top);
  }
  if(h>limit||Math.abs(h-previousHeight)>.43001||options.road.fenceBlocks(e,n,h,radius)||
    [...geometry.colliders,...geometry.floors].some(b=>h+.025<b.max[1]&&h+body-.025>b.min[1]&&overlaps(b)))return;
  return h;
 }
 function supports(p:Foot,tolerance=.08){
  const h=floorAt(p);return h!==undefined&&Math.abs(h-p.height)<=tolerance;
 }
 function supportsStep(from:Foot,to:Foot){
  if(!supports(from)||![to.east,to.north,to.height].every(Number.isFinite))return false;
  const d=Math.hypot(to.east-from.east,to.north-from.north);if(d>10)return false;
  const count=Math.max(1,Math.ceil(d/.08));let h=from.height;
  for(let i=1;i<=count;i++){
   const t=i/count,p={east:from.east+(to.east-from.east)*t,north:from.north+(to.north-from.north)*t,height:h};
   const next=floorAt(p,h);if(next===undefined)return false;h=next;
  }
  return Math.abs(h-to.height)<=.08;
 }
 return {supports,supportsStep,floorAt};
}
