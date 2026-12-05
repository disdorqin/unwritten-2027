import {direction,digest,type Engine,type Region,type Dir} from './engines.ts';
export const RES=65, PATCH_REV='radial-triangle-v1';
export type Patch={key:string,family:string,region:Region,res:number,radius:number,origin:Float64Array,heights:Float32Array,positions:Float32Array,indices:Uint16Array,bytes:number};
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
 return {key:cacheKey(e,r,res),family:familyKey(e),region:r,res,radius:R,origin:o,heights:h,positions:pos,indices,bytes:o.byteLength+h.byteLength+pos.byteLength+indices.byteLength};
}
type V=number[];
export const vertex=(p:Patch,i:number):V=>[0,1,2].map(k=>p.origin[k]+p.positions[i*3+k]);
const sub=(a:V,b:V)=>a.map((v,i)=>v-b[i]),dot=(a:V,b:V)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a:V,b:V)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
// The support query intersects the actual emitted triangle, not a second noise function.
export function meshHeightAt(p:Patch,u:number,v:number):number{
 if(u<0||u>1||v<0||v>1)throw Error('outside patch');
 const n=p.res-1,x=Math.min(n-1,Math.floor(u*n)),y=Math.min(n-1,Math.floor(v*n)),i=y*p.res+x,d=direction(p.region,u,v),ray=[d.x,d.y,d.z];
 const offset=(y*n+x)*6;
 for(let t=0;t<2;t++){const [a,b,c]=Array.from(p.indices.subarray(offset+t*3,offset+t*3+3),j=>vertex(p,j));const ab=sub(b,a),ac=sub(c,a),normal=cross(ab,ac),den=dot(normal,ray);if(Math.abs(den)<1e-12)continue;const r=dot(normal,a)/den,pt=ray.map(z=>z*r),ap=sub(pt,a),D=dot(ab,ab)*dot(ac,ac)-dot(ab,ac)**2,bb=(dot(ac,ac)*dot(ap,ab)-dot(ab,ac)*dot(ap,ac))/D,cc=(dot(ab,ab)*dot(ap,ac)-dot(ab,ac)*dot(ap,ab))/D;if(bb>=-1e-4&&cc>=-1e-4&&bb+cc<=1+1e-4)return r-p.radius;}
 throw Error('radial triangle not found '+u+','+v);
}
export class PatchCache{
 readonly map=new Map<string,Patch>();bytes=0;hits=0;misses=0;
 constructor(readonly limit=8*1024*1024){}
 get(e:Engine,r:Region,res=RES){const k=cacheKey(e,r,res),old=this.map.get(k);if(old){this.hits++;this.map.delete(k);this.map.set(k,old);return old;}this.misses++;const p=build(e,r,res);while(this.bytes+p.bytes>this.limit&&this.map.size){const [key,q]=this.map.entries().next().value!;this.map.delete(key);this.bytes-=q.bytes;}if(p.bytes<=this.limit){this.map.set(k,p);this.bytes+=p.bytes;}return p;}
}
export function canReplaceParent(parent:Region,children:readonly {region:Region,ready:boolean,supportReady:boolean}[]){const required=new Set([0,1].flatMap(x=>[0,1].map(y=>[parent.face,parent.level+1,parent.i*2+x,parent.j*2+y].join('/'))));return children.length===4&&children.every(c=>c.ready&&c.supportReady&&required.delete([c.region.face,c.region.level,c.region.i,c.region.j].join('/')))&&required.size===0;}
// Transfer copies, not cached buffers; detachment cannot corrupt the cache.
export function workerData(p:Patch,generation:number){const data={...p,generation,origin:p.origin.slice(),heights:p.heights.slice(),positions:p.positions.slice(),indices:p.indices.slice()};return {data,transfer:[data.origin.buffer,data.heights.buffer,data.positions.buffer,data.indices.buffer]};}
export function hashPatch(p:Patch){return digest(Buffer.concat([p.heights,p.positions,p.indices].map(x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength))));}
type Edge='west'|'east'|'south'|'north';
export function edgeIndex(res:number,edge:Edge,k:number){return edge==='west'?k*res:edge==='east'?k*res+res-1:edge==='south'?k:(res-1)*res+k;}
function faceUV(face:number,d:Dir):[number,number]{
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
 return {patch:out,maxGap};
}
