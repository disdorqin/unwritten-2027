/** Shared exact triangle queries. No WASM, noise, renderer or native generation.
 * Used by composition and by main-thread consumers of the same frozen arrays. */
export type V=[number,number,number];export type XY=[number,number];
export type SiteFrame={anchor:V;east:V;north:V;up:V};
export type SiteTriangleMesh={key:string;origin:Float64Array;positions:Float32Array;indices:Uint16Array};
export type Hit={height:number;normal:V;bodyFixed:V;triangle:number;kind:'chart'|'transition'|'native';key:string};
export const add=(a:V,b:V):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],scale=(a:V,k:number):V=>[a[0]*k,a[1]*k,a[2]*k],dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=(a:V)=>Math.hypot(...a),unit=(a:V):V=>{const l=len(a);if(!(l>0)||!Number.isFinite(l))throw Error('invalid direction');return scale(a,1/l)};
export function chartPoint(f:SiteFrame,e:number,n:number,h:number):V{return add(f.anchor,add(scale(f.east,e-64),add(scale(f.north,n-64),scale(f.up,h))));}
export function project(f:SiteFrame,p:V):XY{const w=dot(p,f.up),K=dot(f.anchor,f.up);if(!(w>0))throw Error('outside chart hemisphere');return [K*dot(p,f.east)/w,K*dot(p,f.north)/w];}
export function rayTriangle(d:V,a:V,b:V,c:V,radius:number,triangle:number,kind:Hit['kind'],key:string):Hit|undefined{
 const ab=sub(b,a),ac=sub(c,a),normal=cross(ab,ac),den=dot(normal,d);if(Math.abs(den)<1e-12)return;
 const t=dot(normal,a)/den;if(!(t>0))return;const p=scale(d,t),ap=sub(p,a),aa=dot(ab,ab),cc=dot(ac,ac),bc=dot(ab,ac),D=aa*cc-bc*bc;if(!(D>1e-14))return;
 const u=(cc*dot(ap,ab)-bc*dot(ap,ac))/D,v=(aa*dot(ap,ac)-bc*dot(ap,ab))/D;
 if(u< -1e-5||v< -1e-5||u+v>1+1e-5)return;return {height:t-radius,normal:scale(unit(normal),den>0?1:-1),bodyFixed:p,triangle,kind,key};
}
export function createSiteSurface(f:SiteFrame,grid:Float32Array,mesh:SiteTriangleMesh,radius=500000){
 if(grid.length!==257*257||!grid.every(Number.isFinite)||mesh.positions.length%3||mesh.indices.length%3||!mesh.positions.every(Number.isFinite)||!mesh.indices.every(i=>i<mesh.positions.length/3))throw Error('invalid site surface');
 const K=dot(f.anchor,f.up),actual=(i:number):V=>[mesh.origin[0]+mesh.positions[i*3],mesh.origin[1]+mesh.positions[i*3+1],mesh.origin[2]+mesh.positions[i*3+2]],chartVertex=(e:number,n:number)=>chartPoint(f,e*2,n*2,grid[e*257+n]);
 const bin=32,bins=new Map<string,number[]>(),binKey=(x:number,y:number)=>x+'/'+y;
 // Index the emitted V triangles, never an approximating heightmap.
 for(let k=0;k<mesh.indices.length;k+=3){const pts=[mesh.indices[k],mesh.indices[k+1],mesh.indices[k+2]].map(i=>project(f,actual(i)));const lo=[0,1].map(i=>Math.floor(Math.min(...pts.map(p=>p[i]))/bin)),hi=[0,1].map(i=>Math.floor(Math.max(...pts.map(p=>p[i]))/bin));for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++){const q=binKey(x,y),v=bins.get(q)??[];v.push(k);bins.set(q,v);}}
 let disposed=false,minH=Infinity,maxH=-Infinity;for(const h of grid){minH=Math.min(minH,h);maxH=Math.max(maxH,h);}
 function transitionHit(d:V){if(disposed||dot(d,f.up)<=0)return;const q=project(f,d),x=Math.floor(q[0]/bin),y=Math.floor(q[1]/bin);for(const k of bins.get(binKey(x,y))??[]){const t=rayTriangle(d,actual(mesh.indices[k]),actual(mesh.indices[k+1]),actual(mesh.indices[k+2]),radius,k/3,'transition',mesh.key);if(t)return t;}return undefined;}
 function chartHit(d:V){if(disposed||dot(d,f.up)<=0)return;const z=dot(d,f.up),u=dot(d,f.east)/z,v=dot(d,f.north)/z,range=(k:number)=>{const a=(K+minH)*k+64,b=(K+maxH)*k+64;return [Math.max(0,Math.floor(Math.min(a,b)/2)-1),Math.min(255,Math.floor(Math.max(a,b)/2)+1)];},[a,b]=range(u),[c,e]=range(v);
  for(let x=a;x<=b;x++)for(let y=c;y<=e;y++){const p=chartVertex(x,y),q=chartVertex(x+1,y),r=chartVertex(x+1,y+1),t=chartVertex(x,y+1),ix=(x*256+y)*2;const hit=rayTriangle(d,p,q,r,radius,ix,'chart',mesh.key)??rayTriangle(d,p,r,t,radius,ix+1,'chart',mesh.key);if(hit)return hit;}return undefined;}
 return {chartHit,transitionHit,dispose(){disposed=true;bins.clear();}};
}
