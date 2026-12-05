import test from 'node:test';
import assert from 'node:assert/strict';
import {initCosmos,makeIR,makeCJ,planets,direction} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/engines.ts';
import {composeLandforms} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/landforms.ts';
import {build,vertex} from '../../../tools/asset-pipeline/import-source/space-terrain-lab/patch.ts';
test('six-face cube edges and matched authored landforms',async()=>{
 await initCosmos();
 for(const p of planets)for(const raw of [makeIR(p),makeCJ(p)]){
  const e=composeLandforms(raw),edges=new Map<string,number[]>();let compared=0,max=0;
  for(let face=0;face<6;face++){
   const q=build(e,{face,level:0,i:0,j:0},9);
   for(let k=0;k<9;k++)for(const [x,y] of [[0,k],[8,k],[k,0],[k,8]]){
    const d=direction(q.region,x/8,y/8),key=[d.x,d.y,d.z].map(v=>Math.round(v*1e12)).join(','),pos=vertex(q,y*9+x),prev=edges.get(key);
    if(prev){max=Math.max(max,Math.hypot(...pos.map((v,i)=>v-prev[i])));compared++;}else edges.set(key,pos);
   }
  }
  assert(compared>90);assert(max<.1);
  const dir=(x:number,y:number)=>{const n=Math.hypot(x,y,p.radius);return {x:x/n,y:y/n,z:p.radius/n};};
  const phase=p.seed%97/97*Math.PI*2,x=65*Math.sin(phase);
  const features=p.id==='red-gravel'?[[x,0],[x+115,0]]:p.id==='floating-garden'?[[-30,60],[-120,60]]:[[60,-40],[235,-40]];
  const heights=e.heights(features.map(([x,y])=>dir(x,y)));assert(heights[1]-heights[0]>10,p.id+' authored relief too small');
  const outside=dir(2000,2000);assert.equal(e.heights([outside])[0],raw.heights([outside])[0]);console.log('landform',e.id,p.id,'contrast M',heights[1]-heights[0],'global edge M',max,'paired',compared);
  if('dispose'in e)e.dispose();
 }
});
