import assert from 'node:assert/strict';
import {initCosmos,makeIR,makeCJ,planets,direction,WASM_SHA,IR,CJ,type Region,type Engine} from './engines.ts';
import {build,PatchCache,meshHeightAt,vertex,hashPatch,canReplaceParent,workerData,RES,type Patch} from './patch.ts';
import {composeLandforms} from './landforms.ts';
const p95=(x:number[])=>[...x].sort((a,b)=>a-b)[Math.ceil(x.length*.95)-1];
const timed=<T>(fn:()=>T)=>{const t=performance.now(),value=fn();return {value,ms:performance.now()-t};};
const distance=(a:number[],b:number[])=>Math.hypot(...a.map((x,i)=>x-b[i]));
const r={face:4,level:11,i:1023,j:1023},adj={...r,i:r.i+1},parent={face:4,level:10,i:511,j:511};
const children=[0,1].flatMap(i=>[0,1].map(j=>({...parent,level:11,i:parent.i*2+i,j:parent.j*2+j})));
const faceA={face:4,level:11,i:2047,j:1023},faceB={face:0,level:11,i:0,j:1023};
function compare(e:Engine){
 const before=process.memoryUsage(),cache=new PatchCache();
 const seq=[r,adj,r,parent,...children,faceA,faceB,adj,r];
 const times:number[]=[],hits:number[]=[],cold:number[]=[],sampleHashes:string[]=[];
 const patches:Patch[]=[];
 for(const q of seq){const old=cache.hits,{value,ms}=timed(()=>cache.get(e,q));patches.push(value);times.push(ms);(cache.hits>old?hits:cold).push(ms);sampleHashes.push(hashPatch(value));}
 const [a,b,,pa]=patches,fa=patches[8],fb=patches[9],n=RES-1;
 let same=0,cross=0,vertexError=0,meshError=0,coarseShared=0,midGap=0;
 // A common direction edge across +Z/+X faces (same v ordering).
 for(let j=0;j<RES;j++){same=Math.max(same,distance(vertex(a,j*RES+n),vertex(b,j*RES)));cross=Math.max(cross,distance(vertex(fa,j*RES+n),vertex(fb,j*RES)));}
 // Upper-right child shares its even samples with parent.
 const child=patches[7];
 for(let y=0;y<RES;y+=2)for(let x=0;x<RES;x+=2)coarseShared=Math.max(coarseShared,distance(vertex(child,y*RES+x),vertex(pa,(n/2+y/2)*RES+n/2+x/2)));
 for(let j=1;j<n;j+=2){const lo=vertex(child,(j-1)*RES+n),hi=vertex(child,(j+1)*RES+n),mid=vertex(child,j*RES+n);midGap=Math.max(midGap,distance(mid,lo.map((v,i)=>(v+hi[i])/2)));}
 for(const x of [0,1,16,32,63,64])for(const y of [0,1,16,32,63,64])vertexError=Math.max(vertexError,Math.abs(meshHeightAt(a,x/n,y/n)-a.heights[y*RES+x]));
 const uvs=Array.from({length:64},(_,i)=>[(i+.37)/64,((i*17)%64+.63)/64]);
 const exact=e.heights(uvs.map(([u,v])=>direction(r,u,v)));
 uvs.forEach(([u,v],i)=>{meshError=Math.max(meshError,Math.abs(meshHeightAt(a,u,v)-exact[i]))});
 const repeat=timed(()=>build(e,r)),sameHash=hashPatch(a)===hashPatch(repeat.value);
 const native=timed(()=>e.native(r,RES));let nativeDifference=0;
 if(native.value instanceof Float32Array){native.value.forEach((v,i)=>nativeDifference=Math.max(nativeDifference,Math.abs(v-a.heights[i])))}
 else {const d=direction(r,.5,.5),o=[d.x*e.planet.radius,d.y*e.planet.radius,d.z*e.planet.radius];for(let x=0;x<RES;x++)for(let y=0;y<RES;y++){const i=x*RES+y,point=o.map((v,k)=>v+native.value.positions[i*3+k]);nativeDifference=Math.max(nativeDifference,Math.abs(Math.hypot(...point)-e.planet.radius-a.heights[y*RES+x]));}}
 const ok=children.map(region=>({region,ready:true,supportReady:true}));
 assert(canReplaceParent(parent,ok));assert(!canReplaceParent(parent,ok.slice(0,3)));assert(!canReplaceParent(parent,ok.map((x,i)=>({...x,supportReady:i!==1}))));
 const serialize=timed(()=>workerData(a,1)),copied=serialize.value,transfer=timed(()=>structuredClone(copied.data,{transfer:copied.transfer})),cloned=transfer.value;assert.equal(hashPatch(cloned),hashPatch(a));assert.equal(copied.data.positions.byteLength,0);assert(a.positions.byteLength>0);
 const after=process.memoryUsage();
 return {engine:e.id,planet:e.planet.id,seed:e.planet.seed,requests:seq.length,unique:cache.misses,cacheHits:cache.hits,cacheBytes:cache.bytes,patchBytes:a.bytes,coldP50ms:[...cold].sort((a,b)=>a-b)[Math.floor(cold.length/2)],coldP95ms:p95(cold),warmP95ms:p95(hits),coldMs:cold,warmMs:hits,rebuildMs:repeat.ms,sameHash,hash:sampleHashes[0],sameFaceMaxM:same,crossFaceMaxM:cross,coarseSharedMaxM:coarseShared,unstitchedOddVertexGapM:midGap,vertexSupportMaxErrorM:vertexError,interiorAnalyticDifferenceMaxM:meshError,nativeBuildMs:native.ms,nativeHeightDifferenceMaxM:nativeDifference,minHeight:Math.min(...a.heights),maxHeight:Math.max(...a.heights),rssDeltaBytes:after.rss-before.rss,heapDeltaBytes:after.heapUsed-before.heapUsed,arrayBuffersDeltaBytes:after.arrayBuffers-before.arrayBuffers,parentCoverTests:3,transferCopyPass:true,copyMs:serialize.ms,localTransferMs:transfer.ms};
}
async function main(){const [onlyEngine,onlyPlanet,profile]=process.argv.slice(2);if(!onlyEngine||onlyEngine==='cosmos')await initCosmos();const results=[];for(const p of planets){if(onlyPlanet&&p.id!==onlyPlanet)continue;for(const name of ['inertialref','cosmos']){if(onlyEngine&&onlyEngine!==name)continue;const raw=name==='cosmos'?makeCJ(p):makeIR(p),setup=timed(()=>profile==='authored'?composeLandforms(raw):raw),e=setup.value;const result=compare(e);results.push({...result,profile:profile??'raw',profileSetupMs:setup.ms,nativeComparisonScope:profile==='authored'?'raw upstream native vs authored overlay; not a support mismatch':'same raw upstream field'});if('dispose'in e)e.dispose();}}console.log(JSON.stringify({type:'summary',candidateOnly:true,mountAllowed:false,IR,CJ,WASM_SHA,resolution:RES,planets,requestSequence:[r,adj,r,parent,...children,faceA,faceB,adj,r],results}));}
main().catch(e=>{console.error(e);process.exitCode=1});
