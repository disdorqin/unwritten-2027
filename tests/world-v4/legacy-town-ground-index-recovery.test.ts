import {test} from 'node:test';import assert from 'node:assert/strict';
import {createLegacyGroundTileIndex} from '../../src/client/engine/world/legacy-town-ground-visual';
test('fixed 64m ground query equals original scan across arbitrary live masks and exact edges',()=>{
 const tiles=Array.from({length:110},(_,i)=>{const e=i%10*64,n=Math.floor(i/10)*64;return{id:i,rect:{west:e,east:Math.min(e+64,613),south:n,north:Math.min(n+64,683)}};});
 const index=createLegacyGroundTileIndex(tiles),refAt=(e:number,n:number)=>tiles.filter(t=>e>=t.rect.west&&e<=t.rect.east&&n>=t.rect.south&&n<=t.rect.north);
 const refNear=(e:number,n:number,r:number)=>tiles.filter(t=>Math.hypot(Math.max(t.rect.west-e,0,e-t.rect.east),Math.max(t.rect.south-n,0,n-t.rect.north))<r);
 const points:number[][]=[];let seed=42;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
 for(let i=0;i<24000;i++)points.push([i%7?rand()*800-60:Math.floor(rand()*12)*64,i%5?rand()*850-60:Math.floor(rand()*13)*64]);
 points.push([613,683],[614,684],[-1,-1],[0,0],[64,64],[NaN,1],[1,NaN],[Infinity,4],[1e300,1e300],[64,64]);
 const masks=[new Set(tiles.map(t=>t.id)),new Set(tiles.filter(t=>t.id%3!==0).map(t=>t.id)),new Set<number>()];
 const ids=(rows:typeof tiles)=>rows.map(t=>t.id);
 for(const [i,[e,n]] of points.entries()){
  assert.deepEqual(ids(index.at(e!,n!)),ids(refAt(e!,n!)));
  const r=[48,0,1,64,Infinity,NaN,-1][i%7]!;
  assert.deepEqual(ids(index.within(e!,n!,r)),ids(refNear(e!,n!,r)));
  const live=masks[i%3]!;
  const before=refAt(e!,n!).some(t=>live.has(t.id))&&(!r||refNear(e!,n!,r).every(t=>live.has(t.id)));
  const after=index.at(e!,n!).some(t=>live.has(t.id))&&(!r||index.within(e!,n!,r).every(t=>live.has(t.id)));
  assert.equal(after,before);
 }
 assert.deepEqual(ids(index.within(64,64,Number.MIN_VALUE)),ids(refNear(64,64,Number.MIN_VALUE)));
 assert.deepEqual(createLegacyGroundTileIndex([]).at(64,64),[]);
 assert.deepEqual(createLegacyGroundTileIndex([]).within(64,64,Infinity),[]);
});
