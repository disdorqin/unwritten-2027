import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createOriginalRearTerrainColorPort,isOriginalRearTopTile} from '../../src/client/engine/assets/original-rear-terrain-color';
import {rearTerrainColor} from '../../tools/asset-pipeline/export-legacy/q1/rear-art-terrain-style';
test('apply the exact Q1 color algorithm to the pinned 72 rear top tiles and no other views',async()=>{
 const base='public/models/world-v4/legacy/original-rear-ground-r1/',r=JSON.parse(readFileSync(base+'registry.json','utf8'));let count=0,vertices=0,changed=0;
 for(const a of Object.values(r.sharedAssets as Record<string,any>)){
  const pin=a.visual.lods[0];if(!isOriginalRearTopTile(pin.uri))continue;
  const raw=readFileSync('public'+pin.uri);assert.equal(createHash('sha256').update(raw).digest('hex'),pin.sha256);
  const l=raw.readUInt32LE(12),bin=raw.subarray(l+28),g=JSON.parse(raw.subarray(20,l+20).toString()),p=createOriginalRearTerrainColorPort();
  const vals=g.bufferViews.map((v:any)=>new Promise<Uint8Array|null>((resolve,reject)=>p.bufferView.processAsync(v,[Promise.resolve(bin)],(err,b)=>err?reject(err):resolve(b??null))));
  p.global.preprocess(g);const results=await Promise.all(vals);const attrs=g.meshes[0].primitives[0].attributes,pa=g.accessors[attrs.POSITION],na=g.accessors[attrs.NORMAL],ca=g.accessors[attrs.COLOR_0];
  const v=results[ca.bufferView]!;assert(v);const o=new DataView(v.buffer,v.byteOffset,v.byteLength),positions=g.bufferViews[pa.bufferView].byteOffset,normals=g.bufferViews[na.bufferView].byteOffset,colors=g.bufferViews[ca.bufferView].byteOffset;
  for(let i=0;i<results.length;i++)if(i!==ca.bufferView)assert.equal(results[i],null);
  for(let i=0;i<pa.count;i++){const k=i*12,c=rearTerrainColor(bin.readFloatLE(positions+k),-bin.readFloatLE(positions+k+8),bin.readFloatLE(positions+k+4),bin.readFloatLE(normals+k),bin.readFloatLE(normals+k+4),bin.readFloatLE(normals+k+8));
   assert(Math.abs(o.getFloat32(k,true)-c.r)<1e-7);assert(Math.abs(o.getFloat32(k+4,true)-c.g)<1e-7);assert(Math.abs(o.getFloat32(k+8,true)-c.b)<1e-7);vertices++;
   if(Math.abs(bin.readFloatLE(colors+k)-c.r)>1e-6)changed++;
  }count++;
 }assert.equal(count,72);assert(changed>vertices*.98);assert(!isOriginalRearTopTile('/models/world-v4/legacy/original-rear-ground-r1/south-tread-000.glb'));
 console.log({count,vertices,changed});
});
