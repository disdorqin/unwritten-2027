/** Offline walkable corridor survey over C17's actual emitted ring only.
 * No new mesh, terrain function, or locomotion provider. Conservative
 * projected triangle AABB test over the entire pedestrian-width strip. */
type V=[number,number,number];type XY=[number,number];
const dot=(a:V,b:V)=>a.reduce((s,x,i)=>s+x*b[i],0);
const sub=(a:V,b:V)=>a.map((x,i)=>x-b[i]) as V;
const norm=(a:V)=>{const l=Math.hypot(...a);return a.map(x=>x/l) as V;};
const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const cross2=(a:XY,b:XY)=>a[0]*b[1]-a[1]*b[0];
const sub2=(a:XY,b:XY):XY=>[a[0]-b[0],a[1]-b[1]];
const LIMIT=30,WIDTH=.40;
export function surveyRing(comp:any,s:any){
 const K=dot(s.anchor,s.up),project=(p:V):XY=>[K*dot(p,s.east)/dot(p,s.up),K*dot(p,s.north)/dot(p,s.up)];
 const direction=(p:XY)=>norm(s.up.map((x:number,i:number)=>K*x+p[0]*s.east[i]+p[1]*s.north[i]) as V);
 const inner=comp.inner.map(project) as XY[],outer=comp.outer.map(project) as XY[];
 const center=project(comp.chartPoint(256,256,s.grid[128*257+128]));
 const state={selectionKey:comp.key,chartV:true,chartS:true,transitionV:true,transitionS:true,borderReady:comp.coverage.borderRegions,generation:19,expectedGeneration:19};
 const mesh=comp.mesh,verts:V[]=Array.from({length:mesh.positions.length/3},(_,i)=>[0,1,2].map(k=>mesh.origin[k]+mesh.positions[3*i+k]) as V);
 const triangles=[];
 for(let i=0;i<mesh.indices.length;i+=3){
  const a=verts[mesh.indices[i]],b=verts[mesh.indices[i+1]],c=verts[mesh.indices[i+2]],normal=norm(cross(sub(b,a),sub(c,a))),p=[a,b,c].map(project);
  const slope=Math.max(...[a,b,c].map(v=>Math.acos(Math.min(1,dot(normal,norm(v))))*180/Math.PI));
  // Normal dot with unit radial direction over convex triangle has a
  // lower bound from minimum vertex dot when the dot is positive.
  triangles.push({index:i/3,slope,p});
 }
 const border=(loop:XY[],d:XY)=>{
  const hits:number[]=[];
  for(let i=0;i<loop.length;i++){const a=sub2(loop[i],center),b=sub2(loop[(i+1)%loop.length],loop[i]),den=cross2(d,b);if(Math.abs(den)<1e-12)continue;
   const t=cross2(a,b)/den,u=cross2(a,d)/den;if(t>0&&u>=-1e-8&&u<=1+1e-8)hits.push(t);
  }return Math.min(...hits);
 };
 const rejected={slope:0,support:0,edge:0};let best:any=null;
 for(let k=0;k<72;k++){
  const angle=2*Math.PI*k/72,d:XY=[Math.cos(angle),Math.sin(angle)],v:XY=[-d[1],d[0]],r0=border(inner,d),r1=border(outer,d);
  if(!Number.isFinite(r0)||!Number.isFinite(r1)||r1<=r0+10){rejected.edge++;continue;}
  const rel=(p:XY)=>{const q=sub2(p,center);return [q[0]*d[0]+q[1]*d[1],q[0]*v[0]+q[1]*v[1]]};
  const near=triangles.filter(t=>{const p=t.p.map(rel);return Math.max(...p.map(q=>q[0]))>=r0-3&&Math.min(...p.map(q=>q[0]))<=r1+3&&Math.max(...p.map(q=>q[1]))>=-WIDTH&&Math.min(...p.map(q=>q[1]))<=WIDTH;});
  const maxSlope=Math.max(...near.map(x=>x.slope));
  if(!near.length||maxSlope>LIMIT){rejected.slope++;continue;}
  // Exact C surface queries on three parallel lines, including both
  // borders and short chart/native approach strips. Not facility/water.
  const distances=[r0-2,r0,r1,r1+2],n=Math.ceil((r1-r0+4)/.25);
  for(let j=0;j<=n;j++)distances.push(r0-2+(r1-r0+4)*j/n);
  distances.sort((a,b)=>a-b);
  let count=0,maxSampleSlope=0,maxStep=0,minRadialHeight=Infinity,prev:V[]|undefined,first:V|undefined,last:V|undefined,bad=false;const kinds=new Set<string>();
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  const local=(p:V)=>{const v=sub(p,s.anchor);return [dot(v,s.east)+64,dot(v,s.north)+64,dot(v,s.up)]};
  for(const r of distances){
   const hits:V[]=[];
   for(const o of [-.28,0,.28]){
    const q:XY=[center[0]+r*d[0]+o*v[0],center[1]+r*d[1]+o*v[1]],dir=direction(q),hit=comp.sampleReadyGround(dir,state,LIMIT);
    if(!hit){bad=true;break;}
    kinds.add(hit.kind);maxSampleSlope=Math.max(maxSampleSlope,Math.acos(Math.min(1,dot(dir,hit.normal)))*180/Math.PI);
    const p=local(hit.bodyFixed);p.forEach((x,i)=>{lo[i]=Math.min(lo[i],x);hi[i]=Math.max(hi[i],x);});minRadialHeight=Math.min(minRadialHeight,hit.height);
    hits.push(hit.bodyFixed);count++;
   }
   if(bad)break;
   if(prev){for(let i=0;i<3;i++){const delta=sub(hits[i],prev[i]),up=norm(hits[i]);maxStep=Math.max(maxStep,Math.abs(dot(delta,up)));}}
   if(!first)first=hits[1];last=hits[1];prev=hits;
  }
  if(bad||kinds.size!==3||maxStep>.18){rejected.support++;continue;}
  best={angleDegrees:k*5,ringLengthProjectedM:r1-r0,stripHalfWidthProjectedM:WIDTH,ringTrianglesChecked:near.length,maxRingTriangleSlopeDegrees:maxSlope,maxSampleSlopeDegrees:maxSampleSlope,maxStepM:maxStep,minRadialHeightM:minRadialHeight,actualSampleBoundsENH:{min:lo,max:hi},surfaceQueries:count,startENH:local(first!),endENH:local(last!),kinds:[...kinds],meshHash:comp.meshHash,sourceDigest:comp.sourceDigest,onlyTerrain:true,mountAllowed:false};break;
 }
 const steep=triangles.filter(t=>t.slope>LIMIT);
 // Ensure public C slope gate actively rejects actual steep triangles.
 let steepRejected=false;
 if(steep.length){const t=steep.reduce((a,b)=>a.slope>b.slope?a:b);const p=t.p.reduce((s,q)=>[s[0]+q[0]/3,s[1]+q[1]/3] as XY,[0,0] as XY),dir=direction(p);const hit=comp.sampleReadyGround(dir,state);if(hit?.kind==='transition'){const slope=Math.acos(Math.min(1,dot(dir,hit.normal)))*180/Math.PI;if(slope>LIMIT)steepRejected=!comp.sampleReadyGround(dir,state,LIMIT);}}
 return {site:s.id,limitDegrees:LIMIT,triangleCount:triangles.length,steepTriangleCount:steep.length,steepRejected,route:best,rejectedAngles:rejected,scope:'terrain-only ring crossing; chart/native approach sampled, no facility, water, dynamic body or actual controller authority'};
}
