import {supportOnChunk,valueNoise2D,type TerrainChunk,type TerrainSampler,type TerrainSupport} from './index';

/** Pure shared domain-local coordinates, metres. Collider tuples are Three
 * X=E,Y=height,Z=-N; halfExtents stay in the box's own frame. */
export interface TerrainCollider {
 readonly center:readonly [number,number,number];
 readonly halfExtents:readonly [number,number,number];
 readonly yaw?:number;
 readonly role:'support'|'blocker';
 readonly id?:string;
}
export type TerrainMaterialSample=Readonly<{family:string;srgb:string;multiplier:number;tileMetres:16}>;
/** Existing GA21 palette, not a new height generator or texture loader.
 * Pass the canonical mesh vertex height for exactly matching rendered color. */
export function sampleMaterial(sampler:TerrainSampler,east:number,north:number,height?:number):TerrainMaterialSample{
 const h=height??sampler.sample(east,north).height;
 if(![east,north,h].every(Number.isFinite)||east<sampler.bounds.minEast||east>sampler.bounds.maxEast||
    north<sampler.bounds.minNorth||north>sampler.bounds.maxNorth)throw new RangeError('material sample outside terrain bounds');
 return materialForTerrainVertex(sampler.planetId,sampler.seed,east,north,h);
}
export function materialForTerrainVertex(planetId:string,seed:number,east:number,north:number,h:number):TerrainMaterialSample{
 if(![seed,east,north,h].every(Number.isFinite))throw new RangeError('nonfinite terrain material input');
 let family:string,srgb:string;
 if(planetId==='red-gravel'){
  family=h>82?'basalt':h>65?'ironstone':'ochre';srgb=h>82?'#403b38':h>65?'#9a5f49':'#bd8060';
 }else if(planetId==='silent-signal'){
  family=h>55?'silver-rim':h>42?'slate':'dark-regolith';srgb=h>55?'#68747a':h>42?'#3f4b53':'#252d35';
 }else{
  family=h>58?'garden-rock':'garden-soil';srgb=h>58?'#728d86':'#9ab29d';
 }
 return Object.freeze({family,srgb,multiplier:1+valueNoise2D((seed^0x6d2b79f5)>>>0,east/72,north/72)*.08,tileMetres:16});
}
type Point=Readonly<{east:number;north:number;height:number}>;
export type SurfaceSupport=TerrainSupport&Readonly<{source:'terrain'|'platform';surfaceId?:string}>;
export type SurfaceQuery=Readonly<{footHeight:number;maxRise:number;maxDrop:number}>;
export function validateTerrainCollider(b:TerrainCollider){
 if(!b||!['support','blocker'].includes(b.role)||b.center.length!==3||b.halfExtents.length!==3||
  ![...b.center,...b.halfExtents,b.yaw??0].every(Number.isFinite)||b.halfExtents.some(x=>x<0)||
  b.halfExtents[0]<=0||b.halfExtents[2]<=0||(b.role==='blocker'&&b.halfExtents[1]<=0))throw new RangeError('invalid terrain collider');
}
function localXZ(box:TerrainCollider,east:number,north:number){
 const dx=east-box.center[0],dz=-north-box.center[2],a=box.yaw??0,c=Math.cos(a),s=Math.sin(a);
 return [c*dx-s*dz,s*dx+c*dz] as const;
}
function circleHits(b:TerrainCollider,east:number,north:number,radius:number){
 const [x,z]=localXZ(b,east,north),[hx,,hz]=b.halfExtents;
 return Math.hypot(Math.max(0,Math.abs(x)-hx),Math.max(0,Math.abs(z)-hz))<radius;
}
/** Vertical body overlap with exact local oriented boxes. A physical
 * support slab of nonzero thickness also blocks movement from below. */
export function blocked(colliders:readonly TerrainCollider[],foot:Point,radius=.32,height=1.7,includeSupportSlabs=true,maxStepUp=0):boolean{
 if(![foot.east,foot.north,foot.height,radius,height,maxStepUp].every(Number.isFinite)||radius<=0||height<=0||maxStepUp<0)throw new RangeError('body coordinates and dimensions must be finite and positive');
 for(const b of colliders)validateTerrainCollider(b);
 return colliders.some(b=>{
  if(b.role==='support'&&(!includeSupportSlabs||b.halfExtents[1]===0||
    (b.center[1]+b.halfExtents[1]>=foot.height-1e-8&&b.center[1]+b.halfExtents[1]-foot.height<=maxStepUp+1e-8)))return false;
  const cy=b.center[1],hy=b.halfExtents[1];
  return foot.height+height>cy-hy+1e-8&&foot.height<cy+hy-1e-8&&circleHits(b,foot.east,foot.north,radius);
 });
}
/** Enumerate all authored support surfaces at a column. A coarse visual
 * chunk is never support, and no platform outside the canonical domain
 * coverage is fabricated. */
export function supportSurfacesAt(chunks:readonly TerrainChunk[],colliders:readonly TerrainCollider[],east:number,north:number):readonly SurfaceSupport[]{
 if(![east,north].every(Number.isFinite))throw new RangeError('support coordinates must be finite');
 for(const b of colliders)validateTerrainCollider(b);
 const chunk=chunks.find(c=>!c.isDisposed()&&c.lod===2&&east>=c.bounds.minEast&&east<=c.bounds.maxEast&&north>=c.bounds.minNorth&&north<=c.bounds.maxNorth);
 const terrain=chunk&&supportOnChunk(chunk,east,north);if(!terrain)return [];
 const result:SurfaceSupport[]=[{...terrain,source:'terrain'}];
 for(const box of colliders){
  if(box.role!=='support')continue;
  const [x,z]=localXZ(box,east,north),[hx,hy,hz]=box.halfExtents;
  if(Math.abs(x)<=hx&&Math.abs(z)<=hz)result.push({height:box.center[1]+hy,normalEast:0,normalUp:1,normalNorth:0,source:'platform',surfaceId:box.id});
 }
 return Object.freeze(result.sort((a,b)=>b.height-a.height).map(v=>Object.freeze(v)));
}
/** Choose only an actually reachable surface relative to the accepted foot.
 * An unbounded topmost query is intentionally not the movement contract. */
export function supportAt(chunks:readonly TerrainChunk[],colliders:readonly TerrainCollider[],east:number,north:number,query:SurfaceQuery):SurfaceSupport|undefined{
 const {footHeight,maxRise,maxDrop}=query;
 if(![footHeight,maxRise,maxDrop].every(Number.isFinite)||maxRise<0||maxDrop<0)throw new RangeError('invalid support range');
 return supportSurfacesAt(chunks,colliders,east,north).find(s=>s.height<=footHeight+maxRise+1e-8&&s.height>=footHeight-maxDrop-1e-8);
}
