/** C17 authored-site composition: one surface selection, exact immutable chart
 * and exact native cube-window border. No renderer, old domain, or authority.
 * Local projected triangulation only produces the connecting annulus. */
import type {createCanonicalTerrainLab} from './canonical.ts';
import {directionToFace} from './vendor/inertialref/packages/universe/src/regions.ts';
import {vertex,edgeIndex} from './patch.ts';
import type {Planet,Region,Dir} from './cosmos-core.ts';
import {digest,digestAsync,concatBytes} from './byte-hash.ts';
type V=[number,number,number];type XY=[number,number];
type API=ReturnType<typeof createCanonicalTerrainLab>;
export type SiteInput={id:string;planetId:Planet['id'];sourceRevision:string;sourceDigest:string;lat:number;lon:number;anchor:V;east:V;north:V;up:V;grid:Float32Array;size:number;spacing:number;tileRefs:readonly {id:string;visualSha256:string;supportSha256:string}[]};
export type FrozenSiteMesh={key:string;meshHash:string;origin:Float64Array;positions:Float32Array;indices:Uint16Array;normals:Float32Array};
type Node={p:V;q:XY;angle:number};
const TAU=2*Math.PI,LEVEL=12,RES=65,REV='authored-site-exact-annulus-v1';
const add=(a:V,b:V):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a:V,b:V):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],scale=(a:V,k:number):V=>[a[0]*k,a[1]*k,a[2]*k],dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=(a:V)=>Math.hypot(...a),unit=(a:V):V=>{const l=len(a);if(!(l>0)||!Number.isFinite(l))throw Error('invalid direction');return scale(a,1/l)},mix=(a:V,b:V,t:number)=>add(scale(a,1-t),scale(b,t)),vec=(d:V):Dir=>({x:d[0],y:d[1],z:d[2]});
const det=(a:XY,b:XY)=>a[0]*b[1]-a[1]*b[0],d2=(a:XY,b:XY):XY=>[a[0]-b[0],a[1]-b[1]],angle=(a:XY)=>{const v=Math.atan2(a[1],a[0]);return v<0?v+TAU:v;};
const sha=(a:ArrayBufferView)=>digest(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
const requireTrue=(v:boolean,msg:string)=>{if(!v)throw Error(msg);};
type Hit={height:number;normal:V;bodyFixed:V;triangle:number;kind:'chart'|'transition'|'native';key:string};
function rayTriangle(d:V,a:V,b:V,c:V,radius:number,triangle:number,kind:Hit['kind'],key:string):Hit|undefined{
 const ab=sub(b,a),ac=sub(c,a),normal=cross(ab,ac),den=dot(normal,d);if(Math.abs(den)<1e-12)return;
 const t=dot(normal,a)/den;if(!(t>0))return;const p=scale(d,t),ap=sub(p,a),aa=dot(ab,ab),cc=dot(ac,ac),bc=dot(ab,ac),D=aa*cc-bc*bc;if(!(D>1e-14))return;
 const u=(cc*dot(ap,ab)-bc*dot(ap,ac))/D,v=(aa*dot(ap,ac)-bc*dot(ap,ab))/D;
 if(u< -1e-5||v< -1e-5||u+v>1+1e-5)return;return {height:t-radius,normal:scale(unit(normal),den>0?1:-1),bodyFixed:p,triangle,kind,key};
}
export async function createSiteComposition(api:API,s:SiteInput,margin=3,rings=8,frozen?:FrozenSiteMesh){
 requireTrue(/^candidate-x0[1-6]$/.test(s.id)&&api.domainId.startsWith('lab-new-')&&api.planetId===s.planetId&&!api.mountAllowed,'not a new authored chart');
 requireTrue(s.size===257&&s.spacing===2&&s.grid.length===s.size*s.size&&s.grid.every(Number.isFinite)&&s.tileRefs.length===64,'bad authored chart');
 requireTrue(Number.isInteger(margin)&&margin>=2&&margin<=5&&Number.isInteger(rings)&&rings>=4&&rings<=12,'bad transition budget');
 const grid=s.grid.slice(),K=dot(s.anchor,s.up),R=500000;requireTrue(Math.abs(len(s.up)-1)<1e-9&&Math.abs(len(s.east)-1)<1e-9&&Math.abs(len(s.north)-1)<1e-9&&Math.abs(dot(s.east,s.north))<1e-9&&Math.abs(dot(s.east,s.up))<1e-9&&Math.abs(dot(s.north,s.up))<1e-9&&Math.abs(dot(s.anchor,s.east))<1e-6&&Math.abs(dot(s.anchor,s.north))<1e-6,'bad chart frame');
 const chartPoint=(e:number,n:number,h:number):V=>add(s.anchor,add(scale(s.east,e-64),add(scale(s.north,n-64),scale(s.up,h))));
 const chartVertex=(e:number,n:number)=>chartPoint(e*2,n*2,grid[e*s.size+n]);
 const project=(p:V):XY=>{const w=dot(p,s.up);requireTrue(w>0,'outside chart hemisphere');return [K*dot(p,s.east)/w,K*dot(p,s.north)/w];};
 const unproject=(q:XY):V=>unit(add(scale(s.up,K),add(scale(s.east,q[0]),scale(s.north,q[1]))));
 const center=project(chartVertex(128,128));
 const inner:V[]=[];for(let i=0;i<256;i++)inner.push(chartVertex(i,0));for(let j=0;j<256;j++)inner.push(chartVertex(256,j));for(let i=256;i>0;i--)inner.push(chartVertex(i,256));for(let j=256;j>0;j--)inner.push(chartVertex(0,j));
 const uv=inner.map(p=>directionToFace(vec(unit(p)) as any)),face=uv[0].face;requireTrue(uv.every(x=>x.face===face),'site crosses cube face; fail closed');
 const N=2**LEVEL,idx=(v:number)=>Math.floor((v+1)*N/2);
 const i0=Math.min(...uv.map(x=>idx(x.u)))-margin,i1=Math.max(...uv.map(x=>idx(x.u)))+margin,j0=Math.min(...uv.map(x=>idx(x.v)))-margin,j1=Math.max(...uv.map(x=>idx(x.v)))+margin;
 requireTrue(i0>0&&j0>0&&i1<N-1&&j1<N-1&&(i1-i0+1)*(j1-j0+1)<=144,'unsupported cube-window extent');
 let constructing=true,disposed=false;const patches=new Map<string,ReturnType<API['patch']>>(),region=(i:number,j:number):Region=>({face,level:LEVEL,i,j}),pkey=(i:number,j:number)=>i+'/'+j;
 const patch=(i:number,j:number)=>{const k=pkey(i,j),p=patches.get(k);if(p)return p;const q=api.patch(region(i,j),RES);requireTrue(q.radius===R,'radius mismatch');if(constructing)patches.set(k,q);return q;};
 function native(d:V):Hit{
  const f=directionToFace(vec(d) as any),i=Math.max(0,Math.min(N-1,idx(f.u))),j=Math.max(0,Math.min(N-1,idx(f.v))),p=f.face===face?patch(i,j):api.patch({face:f.face,level:LEVEL,i,j},RES),u=Math.max(0,Math.min(1,(f.u+1)*N/2-i)),v=Math.max(0,Math.min(1,(f.v+1)*N/2-j));
  const h=api.surfaceAt(p,u,v,true);if(!h)throw Error('missing canonical native surface');
  return {height:h.height,normal:h.normal,bodyFixed:scale(d,R+h.height),triangle:h.triangle,kind:'native',key:p.key};
 }
 const outer:V[]=[],borderRegions=new Map<string,Region>();let nativeNeighborGap=0;
 function appendEdge(i:number,j:number,edge:'west'|'east'|'south'|'north',reverse:boolean){
  const di=edge==='west'?-1:edge==='east'?1:0,dj=edge==='south'?-1:edge==='north'?1:0,other=edge==='west'?'east':edge==='east'?'west':edge==='south'?'north':'south',p=patch(i,j),neighbor=patch(i+di,j+dj);borderRegions.set(pkey(i+di,j+dj),region(i+di,j+dj));
  for(let k=0;k<RES;k++){const a=vertex(p,edgeIndex(RES,edge,k)) as V,b=vertex(neighbor,edgeIndex(RES,other,k)) as V;nativeNeighborGap=Math.max(nativeNeighborGap,len(sub(a,b)));if(k<RES-1){const q=reverse?RES-1-k:k;outer.push(vertex(p,edgeIndex(RES,edge,q)) as V);}}
 }
 for(let i=i0;i<=i1;i++)appendEdge(i,j0,'south',false);
 for(let j=j0;j<=j1;j++)appendEdge(i1,j,'east',false);
 for(let i=i1;i>=i0;i--)appendEdge(i,j1,'north',true);
 for(let j=j1;j>=j0;j--)appendEdge(i0,j,'west',true);
 requireTrue(nativeNeighborGap<.002,'native neighbor gap');
 const loop=(points:V[]):Node[]=>points.map(p=>{const q=project(p);return {p,q,angle:angle(d2(q,center))};}).sort((a,b)=>a.angle-b.angle);
 const I=loop(inner),O=loop(outer);
 for(const l of [I,O])for(let i=0;i<l.length;i++){const a=l[i],b=l[(i+1)%l.length];requireTrue(det(d2(a.q,center),d2(b.q,center))>1e-9,'non-star or duplicate source border');}
 // Exact perspective-correct intersection with the original 3D edge.
 function sample(l:Node[],a:number):{p:V;rho:number}{
  let lo=0,hi=l.length;while(lo<hi){const m=(lo+hi)>>1;if(l[m].angle<=a)lo=m+1;else hi=m;}
  const A=l[(lo+l.length-1)%l.length],B=l[lo%l.length],d:XY=[Math.cos(a),Math.sin(a)],v=d2(B.q,A.q),q=d2(A.q,center),t=det(q,d)/det(d,v);requireTrue(t>=-1e-7&&t<=1+1e-7,'outside exact edge');
  const f=Math.max(0,Math.min(1,t)),za=dot(A.p,s.up),zb=dot(B.p,s.up),persp=f*za/((1-f)*zb+f*za),p=mix(A.p,B.p,persp),rho=Math.hypot(...d2(project(p),center));return {p,rho};
 }
 const angles=[...I,...O].map(x=>x.angle).sort((a,b)=>a-b).filter((a,i,l)=>!i||a-l[i-1]>1e-10);
 let minWidth=Infinity,maxResidual=0;
 const rayData=angles.map(a=>{const i=sample(I,a),o=sample(O,a);minWidth=Math.min(minWidth,o.rho-i.rho);const delta=len(i.p)-R-native(unit(i.p)).height;maxResidual=Math.max(maxResidual,Math.abs(delta));return {a,i,o,delta};});
 requireTrue(minWidth>100,'transition too narrow');
 const loops:Node[][]=[I];
 for(let k=1;k<rings;k++){const t=k/rings,w=1-t*t*(3-2*t);loops.push(rayData.map(({a,i,o,delta})=>{const r=i.rho+(o.rho-i.rho)*t,q:XY=[center[0]+r*Math.cos(a),center[1]+r*Math.sin(a)],d=unproject(q),h=native(d).height+delta*w,p=scale(d,R+h);return {p,q,angle:a};}));}
 loops.push(O);
 const vertices=loops.flat(),offsets=loops.map((_,i)=>loops.slice(0,i).reduce((n,l)=>n+l.length,0)),pos=new Float32Array(vertices.length*3),origin=new Float64Array(s.anchor),inds:number[]=[];
 vertices.forEach((v,i)=>pos.set(sub(v.p,s.anchor),i*3));
 const actual=(i:number):V=>[origin[0]+pos[i*3],origin[1]+pos[i*3+1],origin[2]+pos[i*3+2]];
 let minArea=Infinity,maxSlope=0;
 function tri(a:number,b:number,c:number){const A=vertices[a].q,B=vertices[b].q,C=vertices[c].q,area=det(d2(B,A),d2(C,A));requireTrue(area>1e-8,'inverted/sliver transition triangle '+area);minArea=Math.min(minArea,area/2);const av=actual(a),bv=actual(b),cv=actual(c),n=unit(cross(sub(bv,av),sub(cv,av))),d=unit(add(add(av,bv),cv));const nd=dot(n,d);requireTrue(nd>0,'inverted emitted triangle');maxSlope=Math.max(maxSlope,Math.acos(Math.min(1,nd)));inds.push(a,b,c);}
 // Cyclic angular zipper, no inserted boundary vertices or T-junctions.
 for(let k=0;k<loops.length-1;k++){const a=loops[k],b=loops[k+1],A=offsets[k],B=offsets[k+1];let i=-1,j=-1;const ai=()=>A+(i+a.length)%a.length,bj=()=>B+(j+b.length)%b.length;while(i<a.length-1||j<b.length-1){const x=i+1<a.length?a[i+1].angle:Infinity,y=j+1<b.length?b[j+1].angle:Infinity;if(x<=y){const p=ai();i++;tri(p,bj(),ai());}else{const p=bj();j++;tri(ai(),p,bj());}}}
 requireTrue(vertices.length<=65535,'transition vertex budget exceeded; split into sectors');const indices=Uint16Array.from(inds),normals=new Float32Array(pos.length),acc=new Float64Array(pos.length);
 for(let i=0;i<indices.length;i+=3){const a=indices[i],b=indices[i+1],c=indices[i+2],n=cross(sub(actual(b),actual(a)),sub(actual(c),actual(a)));for(const q of [a,b,c])for(let k=0;k<3;k++)acc[q*3+k]+=n[k];}
 for(let i=0;i<vertices.length;i++)normals.set(unit([acc[i*3],acc[i*3+1],acc[i*3+2]]),i*3);
 let edgeGap=0;for(const k of [0,loops.length-1])for(let i=0;i<loops[k].length;i++)edgeGap=Math.max(edgeGap,len(sub(actual(offsets[k]+i),loops[k][i].p)));
 requireTrue(edgeGap<.002,'Float32 transition edge mismatch');
 const nativeFamily=patch(i0,j0).family,key=JSON.stringify([REV,nativeFamily,s.id,s.sourceRevision,s.sourceDigest,sha(grid),face,LEVEL,i0,i1,j0,j1,RES,margin,rings,s.anchor,s.east,s.north,s.up]),mesh={key,origin,positions:pos,indices,normals,bytes:origin.byteLength+pos.byteLength+indices.byteLength+normals.byteLength};
 // Cross-runtime Math.* last-bit drift is NOT another support identity.
 // Host may supply the immutable canonical packet (generated once by this
 // exact algorithm). Verify SHA, identity, topology, and bounded numerical
 // agreement before substituting its exact bytes for BOTH V and S.
 const regeneratedHash=await digestAsync(concatBytes([pos,indices,normals]));let canonicalMaxPositionDeltaM=0,canonicalMaxNormalDelta=0;
 if(frozen){
  requireTrue(frozen.key===key&&frozen.origin.length===3&&frozen.origin.every((v,i)=>v===origin[i])&&frozen.positions.length===pos.length&&frozen.normals.length===normals.length&&frozen.indices.length===indices.length,'canonical packet identity/shape mismatch');
  requireTrue(await digestAsync(concatBytes([frozen.positions,frozen.indices,frozen.normals]))===frozen.meshHash,'canonical packet byte hash mismatch');
  requireTrue(frozen.indices.every((v,i)=>v===indices[i]),'canonical topology mismatch');
  for(let i=0;i<pos.length;i+=3){canonicalMaxPositionDeltaM=Math.max(canonicalMaxPositionDeltaM,Math.hypot(pos[i]-frozen.positions[i],pos[i+1]-frozen.positions[i+1],pos[i+2]-frozen.positions[i+2]));canonicalMaxNormalDelta=Math.max(canonicalMaxNormalDelta,Math.hypot(normals[i]-frozen.normals[i],normals[i+1]-frozen.normals[i+1],normals[i+2]-frozen.normals[i+2]));}
  requireTrue(Number.isFinite(canonicalMaxPositionDeltaM)&&canonicalMaxPositionDeltaM<=.0005&&Number.isFinite(canonicalMaxNormalDelta)&&canonicalMaxNormalDelta<=.001,'canonical packet numerical mismatch');
  pos.set(frozen.positions);normals.set(frozen.normals);
 }
 const meshHash=frozen?.meshHash??regeneratedHash;
 // Spatial bins in gnomonic projection, actual emitted vertices. No
 // separate height/noise function for the connecting surface.
 const bin=32,bins=new Map<string,number[]>(),binKey=(x:number,y:number)=>x+'/'+y;
 for(let k=0;k<indices.length;k+=3){const pts=[indices[k],indices[k+1],indices[k+2]].map(i=>project(actual(i)));const lo=[0,1].map(i=>Math.floor(Math.min(...pts.map(p=>p[i]))/bin)),hi=[0,1].map(i=>Math.floor(Math.max(...pts.map(p=>p[i]))/bin));for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++){const q=binKey(x,y),v=bins.get(q)??[];v.push(k);bins.set(q,v);}}
 function transitionHit(d:V){const q=project(d),x=Math.floor(q[0]/bin),y=Math.floor(q[1]/bin);for(const k of bins.get(binKey(x,y))??[]){const t=rayTriangle(d,actual(indices[k]),actual(indices[k+1]),actual(indices[k+2]),R,k/3,'transition',key);if(t)return t;}return undefined;}
 let minH=Infinity,maxH=-Infinity;for(const h of grid){minH=Math.min(minH,h);maxH=Math.max(maxH,h);}
 function chartHit(d:V){const z=dot(d,s.up),u=dot(d,s.east)/z,v=dot(d,s.north)/z,range=(k:number)=>{const a=(K+minH)*k+64,b=(K+maxH)*k+64;return [Math.max(0,Math.floor(Math.min(a,b)/2)-1),Math.min(255,Math.floor(Math.max(a,b)/2)+1)];},[a,b]=range(u),[c,e]=range(v);
  for(let x=a;x<=b;x++)for(let y=c;y<=e;y++){const p=chartVertex(x,y),q=chartVertex(x+1,y),r=chartVertex(x+1,y+1),t=chartVertex(x,y+1),ix=(x*256+y)*2;const hit=rayTriangle(d,p,q,r,R,ix,'chart',key)??rayTriangle(d,p,r,t,R,ix+1,'chart',key);if(hit)return hit;}return undefined;}
 const inside=(d:V)=>{const f=directionToFace(vec(d) as any);return f.face===face&&(f.u+1)*N/2>=i0-1e-9&&(f.u+1)*N/2<=i1+1+1e-9&&(f.v+1)*N/2>=j0-1e-9&&(f.v+1)*N/2<=j1+1+1e-9;};
 const coveredRegions=Array.from({length:i1-i0+1},(_,i)=>Array.from({length:j1-j0+1},(_,j)=>region(i+i0,j+j0))).flat();
 const coverage={face,level:LEVEL,i0,i1,j0,j1,coveredRegions,borderRegions:[...borderRegions.values()],nativeParentUntilAtomicReady:true,exclusive:true,requiresFixedBorderLevel:LEVEL,oldDomainsUntouched:true};
 // Ready is an explicit caller/generation contract, never inferred by
 // geometry. An unready region cannot grant landing support; parent stays V.
 const sampleGround=(d:V,ready:boolean):Hit|undefined=>{if(disposed)throw Error('disposed site composition');d=unit(d);if(!ready)return undefined;if(!inside(d))return native(d);return chartHit(d)??transitionHit(d);};
 type SelectionState={selectionKey:string;chartV:boolean;chartS:boolean;transitionV:boolean;transitionS:boolean;borderReady:readonly Region[];generation:number;expectedGeneration:number};
 function readySelection(state:SelectionState){if(disposed)throw Error('disposed site composition');const B=new Set(state.borderReady.filter(r=>r.level===LEVEL&&r.face===face).map(r=>pkey(r.i,r.j)));return state.selectionKey===key&&state.generation===state.expectedGeneration&&state.chartV&&state.chartS&&state.transitionV&&state.transitionS&&[...borderRegions.keys()].every(k=>B.has(k))?'exclusive-chart-transition':'native-parent-visual-only';}
 function sampleReadyGround(d:V,state:SelectionState,maxSlopeDegrees?:number){if(readySelection(state)!=='exclusive-chart-transition')return undefined;const h=sampleGround(d,true);if(h&&maxSlopeDegrees!==undefined){requireTrue(Number.isFinite(maxSlopeDegrees)&&maxSlopeDegrees>=0&&maxSlopeDegrees<=90,'invalid slope policy');const slope=Math.acos(Math.min(1,dot(unit(d),h.normal)))*180/Math.PI;if(slope>maxSlopeDegrees)return undefined;}return h;}
 function workerData(generation:number){if(disposed)throw Error('disposed site composition');const data={...mesh,generation,origin:mesh.origin.slice(),positions:pos.slice(),indices:indices.slice(),normals:normals.slice()};return {data,transfer:[data.origin.buffer,data.positions.buffer,data.indices.buffer,data.normals.buffer]};}
 const nativePatches=patches.size;constructing=false;patches.clear();
 return {key,mesh,meshHash,coverage,site:s.id,planetId:s.planetId,tileRefs:s.tileRefs,sourceDigest:s.sourceDigest,readySelection,sampleGround,sampleReadyGround,workerData,dispose(){disposed=true;bins.clear();patches.clear();},chartPoint,chartHit,transitionHit,inner:I.map(x=>x.p),outer:O.map(x=>x.p),metrics:{regeneratedHash,canonicalPacketConsumed:!!frozen,canonicalMaxPositionDeltaM,canonicalMaxNormalDelta,edgeGap,nativeNeighborGap,minWidth,maxResidual,maxSlopeDegrees:maxSlope*180/Math.PI,minTriangleAreaM2:minArea,vertices:vertices.length,triangles:indices.length/3,bytes:mesh.bytes,nativePatches,retainedConstructionPatches:patches.size},mountAllowed:false,authority:'none'};
}
