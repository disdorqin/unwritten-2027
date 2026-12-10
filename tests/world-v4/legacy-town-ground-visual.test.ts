import {test} from 'node:test';import assert from 'node:assert/strict';
import {buildLegacyTownGroundTile} from '../../src/client/engine/world/legacy-town-ground-visual';
import {worldBounds,createTerrainGrid} from '../../tools/voxel-tavern/town-blockout/terrain';
const W=worldBounds.width+1,D=worldBounds.depth+1;
test('original native town V uses exactly the same upward 1m triangles as S, and resident tile edges match',()=>{
 const samples={elevation:new Float32Array(W*D),surfaces:new Uint8Array(W*D)};
 for(let n=0;n<D;n++)for(let e=0;e<W;e++){samples.elevation[n*W+e]=Math.fround(12+Math.sin(e*.08)*2+Math.cos(n*.07));samples.surfaces[n*W+e]=e%5;}
 const rect={west:192,east:256,south:128,north:192},grid=createTerrainGrid({samples});
 const fine=buildLegacyTownGroundTile(samples,rect,true),far=buildLegacyTownGroundTile(samples,rect,false);
 assert.equal(fine.indices.length/3,8192);assert(far.indices.length<fine.indices.length);assert.equal(fine.positions.length/3,65*65);
 const edge=(m:typeof fine)=>{const a=new Map<string,number>();for(let i=0;i<m.positions.length;i+=3){const e=m.positions[i]!,n=-m.positions[i+2]!;if(e===0||e===64||n===0||n===64)a.set(e+','+n,m.positions[i+1]!);}return a;};
 assert.deepEqual([...edge(far)].sort(),[...edge(fine)].sort());
 for(const m of [fine,far])for(let i=0;i<m.positions.length;i+=3)assert.equal(m.positions[i+1],grid.groundHeightAt(rect.west+m.positions[i]!,rect.south-m.positions[i+2]!));
 for(let i=0;i<fine.indices.length;i+=3){const [a,b,c]=[...fine.indices.subarray(i,i+3)].map(x=>x*3);const p=fine.positions;assert((p[b+2]!-p[a+2]!)*(p[c]!-p[a]!)-(p[b]!-p[a]!)*(p[c+2]!-p[a+2]!)>0);}
 const masked=buildLegacyTownGroundTile(samples,rect,true,(e,n)=>e<200&&n<136);assert.equal(masked.indices.length/3,8192-128);
});
