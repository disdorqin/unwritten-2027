import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import palette from '../../src/client/engine/assets/original-west-seam-palette.json';
import {originalWestSeamColor,isOriginalWestColorSeam} from '../../src/client/engine/assets/original-west-seam-color';
import {createLegacyCraterStridePort} from '../../src/client/engine/assets/legacy-crater-attribute-stride';
test('seam palette is derived from exactly the pinned original strip face at each metre',()=>{
 const raw=readFileSync('public/models/world-v4/legacy/original-town-west-seam-r1/strip.gltf');
 assert.equal(createHash('sha256').update(raw).digest('hex'),palette.stripSha256);
 const g=JSON.parse(raw.toString()),bin=Buffer.from(g.buffers[0].uri.split(',')[1],'base64');
 const pos=g.bufferViews[0].byteOffset,col=g.bufferViews[2].byteOffset;
 const seen=new Map<number,number[]>();
 for(let i=0;i<g.accessors[0].count;i+=3){
  const edge:number[]=[];
  for(let j=0;j<3;j++)if(Math.abs(bin.readFloatLE(pos+(i+j)*12))<1e-6)edge.push(-bin.readFloatLE(pos+(i+j)*12+8));
  if(edge.length===2&&Math.abs(edge[0]!-edge[1]!)>.9)seen.set(Math.min(...edge),[0,1,2].map(k=>Math.round(bin.readFloatLE(col+i*12+k*4)*255)));
 }
 assert.equal(seen.size,80);for(let n=140;n<220;n++)assert.deepEqual(palette.colors[n-140],seen.get(n));
});
test('only candidate seam colors change on all nine actual pinned GLBs; normal and geometry unchanged',async()=>{
 const registry=JSON.parse(readFileSync('public/models/world-v4/legacy/c/crater-r1/registry.json','utf8'));let altered=0;
 const angle=2*Math.atan2(-.630028,.776572),c=Math.cos(angle),s=Math.sin(angle);
 for(const tile of [-1,0,1])for(const lod of [0,1,2]){
  const uri='/models/world-v4/legacy/q1/crater/q1-crater.'+tile+'.1.lod'+lod+'.glb';
  const pin=Object.values(registry.sharedAssets as Record<string,any>).flatMap(a=>a.visual.lods).find(a=>a.uri===uri)!;
  const glb=readFileSync('public'+uri);assert.equal(createHash('sha256').update(glb).digest('hex'),pin.sha256);
  const l=glb.readUInt32LE(12),bin=glb.subarray(l+28),g=JSON.parse(glb.subarray(20,l+20).toString()),p=createLegacyCraterStridePort(uri+'?v='+pin.sha256);
  const readers=g.bufferViews.map((v:any)=>new Promise<Uint8Array|null>((resolve,reject)=>p.bufferView.processAsync(v,[Promise.resolve(bin)],(err,data)=>err?reject(err):resolve(data??null))));
  p.global.preprocess(g);const out=await Promise.all(readers),a=g.meshes[0].primitives[0].attributes;
  const cv=g.bufferViews[g.accessors[a.COLOR_0].bufferView],pv=g.bufferViews[g.accessors[a.POSITION].bufferView],nv=g.bufferViews[g.accessors[a.NORMAL].bufferView],colors=out[g.accessors[a.COLOR_0].bufferView]!,normals=out[g.accessors[a.NORMAL].bufferView]!;
  assert.equal(out[g.accessors[a.POSITION].bufferView],null);
  let changed=0,untouched=0;
  for(let i=0;i<g.accessors[a.POSITION].count;i++){
   const e=bin.readFloatLE(pv.byteOffset+i*12),n=bin.readFloatLE(pv.byteOffset+i*12+4),offset=cv.byteOffset+i*3;
   // All three pinned edge tiles are clipped at world E=0, at every LOD.
   // Their conservative chunk bounds extend east; their actual V does not.
   assert(-120+c*e-s*n<=.001,'west scenic V must not overlap original town');
   const source=[bin[offset]!,bin[offset+1]!,bin[offset+2]!],expected=originalWestSeamColor(e,n,source[0]!,source[1]!,source[2]!)??source;
   assert.deepEqual([colors[i*4],colors[i*4+1],colors[i*4+2]],expected);
   assert.equal(colors[i*4+3],255);
   if(expected.some((v,j)=>v!==source[j]))changed++;else untouched++;
   for(let k=0;k<3;k++)assert.equal(normals[i*4+k],bin[nv.byteOffset+i*3+k]);
  }
  assert(untouched>0);altered+=changed;console.log(uri,'changed',changed,'unchanged',untouched);
 }
 assert(altered>0);
 assert.equal(isOriginalWestColorSeam('/models/world-v4/legacy/q1/crater/q1-crater.0.0.lod0.glb'),false);
});
