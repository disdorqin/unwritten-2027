import test from 'node:test';
import assert from 'node:assert/strict';
import {initCosmos,makeCJ,planets,direction} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/engines.ts';
import {composeLandforms} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/landforms.ts';
import {build,meshSurfaceAt,meshHeightAt,stitchEdges,hashPatch,vertex,edgeIndex,workerData,RES} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/patch.ts';
const r={face:4,level:11,i:1023,j:1023},east={face:4,level:10,i:512,j:511},north={face:4,level:10,i:511,j:512};
test('canonical actual triangle normal and multi-edge stitch on each authored planet',async()=>{
 await initCosmos();for(const p of planets){const e=composeLandforms(makeCJ(p)),a=build(e,r),b=build(e,east),c=build(e,north);
 const neighbors=[{edge:'east' as const,coarse:b,coarseEdge:'west' as const},{edge:'north' as const,coarse:c,coarseEdge:'south' as const}];
 const x=stitchEdges(a,neighbors),y=stitchEdges(a,[...neighbors].reverse());assert.equal(x.patch.key,y.patch.key);assert.equal(hashPatch(x.patch),hashPatch(y.patch));assert(x.cornerGap<.002);
 for(let k=0;k<RES;k++){const t=k/(RES-1);assert(Math.abs(meshHeightAt(x.patch,1,t)-meshHeightAt(b,0,.5+t/2))<.002);assert(Math.abs(meshHeightAt(x.patch,t,1)-meshHeightAt(c,.5+t/2,0))<.002);}
 let minDot=1,maxLenError=0;
 for(let i=0;i<a.heights.length;i++){const n=x.patch.normals.subarray(i*3,i*3+3),v=vertex(x.patch,i),len=Math.hypot(...v);const dot=n.reduce((s,z,k)=>s+z*v[k]/len,0);minDot=Math.min(dot,minDot);maxLenError=Math.max(maxLenError,Math.abs(Math.hypot(...n)-1));}
 assert(minDot>0);assert(maxLenError<1e-6);
 for(let k=0;k<100;k++){const u=(k+.35)/100,v=((k*29)%100+.7)/100,hit=meshSurfaceAt(x.patch,u,v),d=direction(r,u,v);assert(Number.isFinite(hit.height));assert(Math.abs(Math.hypot(...hit.normal)-1)<1e-10);assert(hit.normal[0]*d.x+hit.normal[1]*d.y+hit.normal[2]*d.z>0);assert.equal(hit.height,meshHeightAt(x.patch,u,v));}
 assert.throws(()=>stitchEdges(a,[neighbors[0],neighbors[0]]));
 const bad={...c,positions:c.positions.slice()};const i=edgeIndex(c.res,'south',(c.res-1)/2+ (c.res-1)/2);bad.positions[i*3+2]+=1;
 assert.throws(()=>stitchEdges(a,[neighbors[0],{...neighbors[1],coarse:bad}]),/inconsistent/);
 const {data,transfer}=workerData(x.patch,1),cloned=structuredClone(data,{transfer});assert.equal(hashPatch(cloned),hashPatch(x.patch));assert.equal(data.normals.byteLength,0);assert(x.patch.normals.byteLength>0);
 console.log('C17',p.id,'corner',x.cornerGap,'edge',x.maxGap,'unit normal error',maxLenError,'min radial dot',minDot,'patch bytes',a.bytes);e.dispose();}
});
