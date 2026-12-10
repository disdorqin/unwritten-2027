import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {originalWeiyangRingSelection} from '../../../src/client/engine/world/original-weiyang-ring';
import {createGoalBMountedExpedition} from '../../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
test('three pinned GLBs preserve deck heights; original mounted guest physics independently accepts a full ring on each floor',async()=>{
 const {registry,visualDependencies,sourceGridSurfaces}=originalWeiyangRingSelection(),ship=createGoalBMountedExpedition(()=>false);
 try{
  assert.ok(await ship.prepare('weiyang-hub'));assert.equal(registry.chunks.length,3);
  for(const [i,chunk] of registry.chunks.entries()){
   const url=chunk.assets![0]!.visual.lods[0]!.uri,pin=visualDependencies.get(url)![0]!,b=await readFile('public'+url),h=(i-1)*6;
   assert.equal(b.length,pin.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),pin.sha256);
   const gltf=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12))),floor=gltf.nodes.find((n:{name?:string})=>n.name?.endsWith('-annular-walkway'));
   assert.ok(floor);assert.equal(floor.translation?.[1]??0,h);assert.deepEqual(chunk.instances[0]!.transform.position,[256,256,0]);
   const s=sourceGridSurfaces.get(chunk.chunkId)!,step=(east:number,north:number)=>s.walkSupport!({east,north,radius:.28,maxStep:.3,standH:h});
   for(let k=0;k<720;k++){const a=2*Math.PI*k/720,e=256+38*Math.cos(a),n=256+38*Math.sin(a);assert.equal(step(e,n),h);assert.ok(ship.canStand('weiyang-hub',{east:e,north:n,height:h}));}
   assert.equal(step(256,256),null);assert.equal(step(256,296),null);assert.equal(step(256,295.2),h);
  }
 }finally{ship.dispose();}
});
