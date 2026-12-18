import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createOriginalTownBirthForest,originalTownBirthForestPanorama,originalTownBirthForestPin} from '../../src/client/engine/world/original-town-birth-forest';
test('fixed wide-view forest is the four bounded A banks, no detailed substitute',async()=>{
  assert(originalTownBirthForestPanorama(223,180));
  assert(!originalTownBirthForestPanorama(192,192));
  assert(!originalTownBirthForestPanorama(218,192)); // strict distance >26
  assert(!originalTownBirthForestPanorama(288,384));
  assert(!originalTownBirthForestPanorama(NaN,180));
  const bytes=readFileSync('public'+originalTownBirthForestPin.uri);
  assert.equal(bytes.length,originalTownBirthForestPin.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),originalTownBirthForestPin.sha256);
  const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  const nodes=j.nodes.filter((n:{mesh?:number})=>n.mesh!==undefined);
  assert.equal(nodes.length,8);
  assert.deepEqual(nodes.map((n:any)=>j.accessors[n.extensions.EXT_mesh_gpu_instancing.attributes._COLOR_0].count),
    [447,453,453,67,466,305,305,84]);
  type Args=Parameters<typeof createOriginalTownBirthForest>;
  let name:string|undefined;
  const world={addChild:(e:{name:string})=>{name=e.name;}};
  const pool={load:async()=>({instantiate:()=>({name:'asset scene root'})}),
    acquire:()=>true,release:()=>{},disposeInstance:()=>{}};
  const visual=createOriginalTownBirthForest(world as unknown as Args[0],pool as unknown as Args[1],e=>{throw e;});
  try{
    visual.update(true);
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert.equal(name,'original-town-birth-forest');
  }finally{visual.dispose();}
});
