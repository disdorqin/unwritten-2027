import {direction,type Region,type Dir} from './cosmos-core.ts';
import type {Engine} from './engines.ts';
import {digest,concatBytes} from './byte-hash.ts';
export const RES=65, PATCH_REV='radial-triangle-normal-v2';
export type Patch={key:string,family:string,region:Region,res:number,radius:number,origin:Float64Array,heights:Float32Array,positions:Float32Array,indices:Uint16Array,normals:Float32Array,bytes:number};
export function directions(r:Region,res=RES){return Array.from({length:res*res},(_,i)=>direction(r,(i%res)/(res-1),Math.floor(i/res)/(res-1)));}
export function familyKey(e:Engine,protectionRevision='no-old-domain-replacement'){return JSON.stringify([e.id,e.revision,e.planet,PATCH_REV,protectionRevision]);}
export function cacheKey(e:Engine,r:Region,res=RES,protectionRevision='no-old-domain-replacement'){return JSON.stringify([familyKey(e,protectionRevision),r.face,r.level,r.i,r.j,res]);}
export function build(e:Engine,r:Region,res=RES):Patch{
 if(!Number.isInteger(res)||res<3||res>255)throw Error('invalid resolution');
 if(!Number.isInteger(r.face)||r.face<0||r.face>5||!Number.isInteger(r.level)||r.level<0||r.level>22||![r.i,r.j].every(i=>Number.isInteger(i)&&i>=0&&i<2**r.level))throw Error('invalid region');
 const ds=directions(r,res),h=e.heights(ds);if(h.length!==res*res||!h.every(Number.isFinite))throw Error('invalid heightfield');
 const c=direction(r,.5,.5),R=e.planet.radius,o=new Float64Array([c.x*R,c.y*R,c.z*R]),pos=new Float32Array(h.length*3),indices=new Uint16Array((res-1)**2*6);
 ds.forEach((d,i)=>{const rr=R+h[i];pos.set([d.x*rr-o[0],d.y*rr-o[1],d.z*rr-o[2]],i*3)});
 let k=0;for(let y=0;y<res-1;y++)for(let x=0;x<res-1;x++){const i=y*res+x;indices.set([i,i+1,i+res+1,i,i+res+1,i+res],k);k+=6;}
 // Winding is outward for all cube faces (test radial dot); reverse if required.
 const a=vertex({origin:o,positions:pos} as Patch,indices[0]),b=vertex({origin:o,positions:pos} as Patch,indices[1]),c2=vertex({origin:o,positions:pos} as Patch,indices[2]);
 if(dot(cross(sub(b,a),sub(c2,a)),a)<0)for(let i=0;i<indices.length;i+=3){const z=indices[i+1];indices[i+1]=indices[i+2];indices[i+2]=z;}
 const normals=meshNormals(pos,indices);
 return {key:cacheKey(e,r,res),family:familyKey(e),region:r,res,radius:R,origin:o,heights:h,positions:pos,indices,normals,bytes:o.byteLength+h.byteLength+pos.byteLength+indices.byteLength+normals.byteLength};
}
type V=number[];
export const vertex=(p:Patch,i:number):V=>[0,1,2].map(k=>p.origin[k]+p.positions[i*3+k]);
const sub=(a:V,b:V)=>a.map((v,i)=>v-b[i]),dot=(a:V,b:V)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a:V,b:V)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
// Visual vertex normals from emitted triangles; physical normal is the actual hit face.
export function meshNormals(pos:Float32Array,idx:Uint16Array){
 const acc=new Float64Array(pos.length);
 for(let k=0;k<idx.length;k+=3){
  const a=idx[k]*3,b=idx[k+1]*3,c=idx[k+2]*3;
  const x=pos[b]-pos[a],y=pos[b+1]-pos[a+1],z=pos[b+2]-pos[a+2],u=pos[c]-pos[a],v=pos[c+1]-pos[a+1],w=pos[c+2]-pos[a+2];
  const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
  for(const i of [a,b,c]){acc[i]+=nx;acc[i+1]+=ny;acc[i+2]+=nz;}
 }
 const out=new Float32Array(acc.length);
 for(let i=0;i<acc.length;i+=3){const len=Math.hypot(acc[i],acc[i+1],acc[i+2]);if(!(len>0))throw Error('degenerate normal');out[i]=acc[i]/len;out[i+1]=acc[i+1]/len;out[i+2]=acc[i+2]/len;}
 return out;
}
// The support query intersects the actual emitted triangle, not a second noise function.
export function meshSurfaceAt(p:Patch,u:number,v:number):{height:number,normal:[number,number,number],triangle:number}{
 if(!Number.isFinite(u)||!Number.isFinite(v))throw Error('invalid coordinates');
 if(u<0||u>1||v<0||v>1)throw Error('outside patch');
 const n=p.res-1,x=Math.min(n-1,Math.floor(u*n)),y=Math.min(n-1,Math.floor(v*n)),i=y*p.res+x,d=direction(p.region,u,v),ray=[d.x,d.y,d.z];
 function cell(cx:number,cy:number){
 const offset=(cy*n+cx)*6;
 for(let t=0;t<2;t++){const [a,b,c]=Array.from(p.indices.subarray(offset+t*3,offset+t*3+3),j=>vertex(p,j));const ab=sub(b,a),ac=sub(c,a),normal=cross(ab,ac),den=dot(normal,ray);if(Math.abs(den)<1e-12)continue;const r=dot(normal,a)/den,pt=ray.map(z=>z*r),ap=sub(pt,a),D=dot(ab,ab)*dot(ac,ac)-dot(ab,ac)**2,bb=(dot(ac,ac)*dot(ap,ab)-dot(ab,ac)*dot(ap,ac))/D,cc=(dot(ab,ab)*dot(ap,ac)-dot(ab,ac)*dot(ap,ab))/D;if(bb>=-1e-4&&cc>=-1e-4&&bb+cc<=1+1e-4){const l=Math.hypot(...normal),sign=den>0?1:-1;return {height:r-p.radius,normal:normal.map(x=>x/l*sign) as [number,number,number],triangle:offset/3+t};}}
 }
 const primary=cell(x,y);if(primary)return primary;
 // At an emitted grid seam Float32 vertex displacement may move a ray
 // into the immediately adjacent cell. Search only when primary failed;
 // retain the original triangle barycentric tolerance and exact face.
 for(let cy=Math.max(0,y-1);cy<=Math.min(n-1,y+1);cy++)for(let cx=Math.max(0,x-1);cx<=Math.min(n-1,x+1);cx++){if(cx===x&&cy===y)continue;const hit=cell(cx,cy);if(hit)return hit;}
 // On the *nominal exterior boundary only*, admit an actual emitted
 // edge point within the existing 2mm seam tolerance. No extrapolation
 // beyond the cell and no interior hole filling. The face normal belongs
 // to the triangle that owns that actual edge segment.
 const candidates=[...(u===0?[meshEdgeSurfaceAt(p,'west',v)]:[]),...(u===1?[meshEdgeSurfaceAt(p,'east',v)]:[]),...(v===0?[meshEdgeSurfaceAt(p,'south',u)]:[]),...(v===1?[meshEdgeSurfaceAt(p,'north',u)]:[])].filter(Boolean).sort((a,b)=>a!.rayGapM-b!.rayGapM);
 if(candidates.length){const h=candidates[0]!;return {height:h.height,normal:h.normal,triangle:h.triangle};}
 throw Error('radial triangle not found '+u+','+v);
}
export function meshHeightAt(p:Patch,u:number,v:number){return meshSurfaceAt(p,u,v).height;}
export class PatchCache{
 readonly map=new Map<string,Patch>();bytes=0;hits=0;misses=0;evictions=0;
 constructor(readonly limit=8*1024*1024){}
 get(e:Engine,r:Region,res=RES){const k=cacheKey(e,r,res),old=this.map.get(k);if(old){this.hits++;this.map.delete(k);this.map.set(k,old);return old;}this.misses++;const p=build(e,r,res);while(this.bytes+p.bytes>this.limit&&this.map.size){const [key,q]=this.map.entries().next().value!;this.map.delete(key);this.bytes-=q.bytes;this.evictions++;}if(p.bytes<=this.limit){this.map.set(k,p);this.bytes+=p.bytes;}return p;}
}
export function canReplaceParent(parent:Region,children:readonly {region:Region,ready:boolean,supportReady:boolean}[]){const required=new Set([0,1].flatMap(x=>[0,1].map(y=>[parent.face,parent.level+1,parent.i*2+x,parent.j*2+y].join('/'))));return children.length===4&&children.every(c=>c.ready&&c.supportReady&&required.delete([c.region.face,c.region.level,c.region.i,c.region.j].join('/')))&&required.size===0;}
// Transfer copies, not cached buffers; detachment cannot corrupt the cache.
export function workerData(p:Patch,generation:number){const data={...p,generation,origin:p.origin.slice(),heights:p.heights.slice(),positions:p.positions.slice(),indices:p.indices.slice(),normals:p.normals.slice()};return {data,transfer:[data.origin.buffer,data.heights.buffer,data.positions.buffer,data.indices.buffer,data.normals.buffer]};}
export function hashPatch(p:Patch){return digest(concatBytes([p.heights,p.positions,p.indices,p.normals]));}
export type Edge='west'|'east'|'south'|'north';
export function edgeIndex(res:number,edge:Edge,k:number){return edge==='west'?k*res:edge==='east'?k*res+res-1:edge==='south'?k:(res-1)*res+k;}
/** Exact closest point on a real emitted outer edge segment. The only
 * tolerance is 2mm from the nominal radial ray, not a synthetic floor. */
export function meshEdgeSurfaceAt(p:Patch,edge:Edge,t:number){
 if(!Number.isFinite(t)||t<0||t>1)throw Error('invalid edge coordinate');
 const n=p.res-1,u=edge==='west'?0:edge==='east'?1:t,v=edge==='south'?0:edge==='north'?1:t,d=direction(p.region,u,v),ray=[d.x,d.y,d.z],k=Math.min(n-1,Math.floor(t*n));
 let best:{height:number;normal:[number,number,number];triangle:number;bodyFixed:number[];rayGapM:number}|undefined;
 for(let j=Math.max(0,k-1);j<=Math.min(n-1,k+1);j++){
  const ia=edgeIndex(p.res,edge,j),ib=edgeIndex(p.res,edge,j+1),a=vertex(p,ia),b=vertex(p,ib),ab=sub(b,a),c=cross(a,ray),e=cross(ab,ray),den=dot(e,e);if(!(den>0))continue;
  const q=Math.max(0,Math.min(1,-dot(c,e)/den)),pt=a.map((x,i)=>x+q*ab[i]),gap=Math.hypot(...cross(pt,ray));if(gap>.002||best&&gap>=best.rayGapM)continue;
  const x=edge==='west'?0:edge==='east'?n-1:j,y=edge==='south'?0:edge==='north'?n-1:j,off=(y*n+x)*6;
  for(let z=0;z<2;z++){const ids=Array.from(p.indices.subarray(off+3*z,off+3*z+3));if(!ids.includes(ia)||!ids.includes(ib))continue;const [A,B,C]=ids.map(i=>vertex(p,i)),normal=cross(sub(B,A),sub(C,A)),l=Math.hypot(...normal),sign=dot(normal,ray)>0?1:-1;if(!(l>0))continue;best={height:Math.hypot(...pt)-p.radius,normal:normal.map(x=>x/l*sign) as [number,number,number],triangle:off/3+z,bodyFixed:pt,rayGapM:gap};}
 }
 return best;
}
export function faceUV(face:number,d:Dir):[number,number]{
 const {x,y,z}=d;switch(face){case 0:return [-z/x,y/x];case 1:return [z/-x,y/-x];case 2:return [x/y,-z/y];case 3:return [x/-y,z/-y];case 4:return [x/z,y/z];case 5:return [-x/-z,y/-z];default:throw Error('bad face');}
}
// Map each fine edge direction onto a real coarse edge, then intersect the radial
// line with its emitted chord. No skirt and no invented support surface.
export function stitchEdge(fine:Patch,coarse:Patch,edge:Edge,coarseEdge:Edge){
 if(fine.family!==coarse.family||fine.region.level!==coarse.region.level+1||fine.radius!==coarse.radius||fine.res!==coarse.res)throw Error('requires one-level same-grid neighbour');
 const out={...fine,key:fine.key+'|stitch:'+edge+':'+coarse.key+':'+coarseEdge,positions:fine.positions.slice(),heights:fine.heights.slice()};
 const n=fine.res-1,span=2**coarse.region.level;
 let maxGap=0;
 for(let k=0;k<=n;k++){
  const t=k/n,u=edge==='west'?0:edge==='east'?1:t,v=edge==='south'?0:edge==='north'?1:t,d=direction(fine.region,u,v),ray=[d.x,d.y,d.z];
  const [cu,cv]=faceUV(coarse.region.face,d),s=(cu+1)*span/2-coarse.region.i,w=(cv+1)*span/2-coarse.region.j;
  const parallel=coarseEdge==='west'||coarseEdge==='east'?w:s,fixed=coarseEdge==='west'||coarseEdge==='east'?s:w,expected=coarseEdge==='east'||coarseEdge==='north'?1:0;
  if(Math.abs(fixed-expected)>1e-8||parallel< -1e-8||parallel>1+1e-8)throw Error('not an actual coarse edge');
  const at=Math.max(0,Math.min(n,parallel*n)),j=Math.min(n-1,Math.floor(at));
  const a=vertex(coarse,edgeIndex(coarse.res,coarseEdge,j)),b=vertex(coarse,edgeIndex(coarse.res,coarseEdge,j+1)),ab=sub(b,a);
  const c=cross(a,ray),e=cross(ab,ray),q=Math.max(0,Math.min(1,-dot(c,e)/dot(e,e)));
  const target=a.map((x,i)=>x+q*ab[i]),i=edgeIndex(fine.res,edge,k);
  out.positions.set(target.map((x,j)=>x-fine.origin[j]),i*3);out.heights[i]=Math.hypot(...target)-fine.radius;
  maxGap=Math.max(maxGap,Math.hypot(...sub(vertex(out,i),target)));
 }
 out.normals=meshNormals(out.positions,out.indices);
 return {patch:out,maxGap};
}
// Atomic, order-independent multi-edge stitch. If two coarse neighbours
// disagree at the shared corner, keep the old parent and reject the candidate.
export function stitchEdges(fine:Patch,neighbors:readonly {edge:Edge,coarse:Patch,coarseEdge:Edge}[]){
 const ordered=[...neighbors].sort((a,b)=>a.edge.localeCompare(b.edge));
 if(new Set(ordered.map(n=>n.edge)).size!==ordered.length)throw Error('duplicate fine edge');
 const out={...fine,positions:fine.positions.slice(),heights:fine.heights.slice()};
 const seen=new Map<number,number[]>();let maxGap=0,cornerGap=0;
 for(const n of ordered){const r=stitchEdge(fine,n.coarse,n.edge,n.coarseEdge);maxGap=Math.max(maxGap,r.maxGap);
  for(let k=0;k<fine.res;k++){const i=edgeIndex(fine.res,n.edge,k),v=vertex(r.patch,i),prior=seen.get(i);
   if(prior){const gap=Math.hypot(...sub(v,prior));cornerGap=Math.max(cornerGap,gap);if(gap>.002)throw Error('inconsistent mixed-LOD corner; retain parent');continue;}
   seen.set(i,v);out.positions.set(r.patch.positions.subarray(i*3,i*3+3),i*3);out.heights[i]=r.patch.heights[i];
  }
 }
 out.key=fine.key+'|edges:'+JSON.stringify(ordered.map(n=>[n.edge,n.coarse.key,n.coarseEdge]));
 out.normals=meshNormals(out.positions,out.indices);
 return {patch:out,maxGap,cornerGap};
}
