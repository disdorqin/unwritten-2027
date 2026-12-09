/** Geometry check over selected native triangles. No new stitching/noise.
 * The finer entire edge maps to the same-level or coarse neighbor edge,
 * including cube-face crossings. Check all emitted edge vertices and midpoints. */
import {direction,type Region,type Dir} from './cosmos-core.ts';
import {faceUV,meshSurfaceAt,meshEdgeSurfaceAt,type Patch,type Edge} from './patch.ts';
const edges:Edge[]=['west','east','south','north'],eps=1e-8;
const uv=(e:Edge,t:number):[number,number]=>[e==='west'?0:e==='east'?1:t,e==='south'?0:e==='north'?1:t];
const positive=(face:number,d:Dir)=>[d.x,-d.x,d.y,-d.y,d.z,-d.z][face]>0;
function local(r:Region,d:Dir){if(!positive(r.face,d))return;const [x,y]=faceUV(r.face,d),n=2**r.level;return [(x+1)*n/2-r.i,(y+1)*n/2-r.j] as [number,number];}
const inside=(p:[number,number])=>p.every(x=>x>=-eps&&x<=1+eps);
function boundary(p:[number,number],edge:Edge){return Math.abs(p[edge==='west'||edge==='east'?0:1]-(edge==='east'||edge==='north'?1:0))<eps;}
export function sharedNativeEdge(a:Patch,b:Patch){
 if(a.family!==b.family)throw Error('different terrain family');
 const fine=a.region.level>=b.region.level?a:b,coarse=fine===a?b:a;
 for(const edge of edges){const pts=[0,.5,1].map(t=>local(coarse.region,direction(fine.region,...uv(edge,t))));if(pts.some(p=>!p||!inside(p)))continue;for(const other of edges)if(pts.every(p=>boundary(p!,other))&&Math.hypot(pts[0]![0]-pts[2]![0],pts[0]![1]-pts[2]![1])>eps)return {fine,coarse,edge,coarseEdge:other};}
}
export function nativeSeamProof(a:Patch,b:Patch){
 const p=sharedNativeEdge(a,b);if(!p)return;const {fine,coarse,edge,coarseEdge}=p;
 if(fine.region.level-coarse.region.level>1||fine.res!==coarse.res)throw Error('unsupported native LOD or resolution gap');
 let maxGapM=0;const count=(fine.res-1)*2+1;
 for(let i=0;i<count;i++){const v=uv(edge,i/(count-1)),d=direction(fine.region,...v),q=local(coarse.region,d)!;const cu=Math.max(0,Math.min(1,q[0])),cv=Math.max(0,Math.min(1,q[1])),ft=i/(count-1),ct=coarseEdge==='west'||coarseEdge==='east'?cv:cu,A=meshEdgeSurfaceAt(fine,edge,ft),B=meshEdgeSurfaceAt(coarse,coarseEdge,ct);if(!A||!B)throw Error('actual edge ray miss');
  const h1=meshSurfaceAt(fine,...v).height,h2=meshSurfaceAt(coarse,coarseEdge==='west'?0:coarseEdge==='east'?1:cu,coarseEdge==='south'?0:coarseEdge==='north'?1:cv).height;
  maxGapM=Math.max(maxGapM,Math.hypot(...A.bodyFixed.map((x,k)=>x-B.bodyFixed[k])),Math.abs(h1-h2));}
 return {fineKey:fine.key,coarseKey:coarse.key,edge,coarseEdge,samples:count,maxGapM};
}
