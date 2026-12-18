import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createOriginalTownBirthForestCells,originalTownBirthForestCellPins,originalTownForestCellWantsWide} from '../../src/client/engine/world/original-town-birth-forest-cells';

test('each fixed cell exports paired original instance matrices and colours',()=>{
 const decode=(pin:typeof originalTownBirthForestCellPins[number])=>{
   const bytes=readFileSync('public'+pin.uri);
   assert.equal(bytes.length,pin.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
   const len=bytes.readUInt32LE(12),j=JSON.parse(bytes.subarray(20,20+len).toString());
   return j.nodes.filter((n:any)=>n.mesh!==undefined).map((n:any)=>{
     const a=n.extensions.EXT_mesh_gpu_instancing.attributes;
     return ['TRANSLATION','ROTATION','SCALE','_COLOR_0'].map(key=>{
       const v=j.bufferViews[j.accessors[a[key]].bufferView],start=28+len+(v.byteOffset??0);
       return bytes.subarray(start,start+v.byteLength);
     });
   });
 };
 assert.equal(originalTownBirthForestCellPins.length,8);
 for(let i=0;i<8;i+=2)assert.deepEqual(decode(originalTownBirthForestCellPins[i]!),decode(originalTownBirthForestCellPins[i+1]!));
});
test('one tier per cell, far remains on detail failure, original boundaries and clean exit',async()=>{
 assert(originalTownForestCellWantsWide(14,true));
 assert(!originalTownForestCellWantsWide(13.99,true));
 assert(!originalTownForestCellWantsWide(26,false));
 assert(originalTownForestCellWantsWide(26.01,false));
 type Args=Parameters<typeof createOriginalTownBirthForestCells>;
 type Root={name:string;enabled:boolean};
 let now=0,errors=0;
 const roots=new Map<string,Root>();
 const loads:{id:string;signal:AbortSignal;done:()=>void;fail:()=>void}[]=[];
 const next=()=>new Promise<void>(resolve=>setImmediate(resolve));
 const pool={
   load:(key:{assetId:string},{signal}:{signal:AbortSignal})=>new Promise((resolve,reject)=>{
    loads.push({id:key.assetId,signal,done:()=>resolve({instantiate:()=>({name:'placeholder',enabled:true})}),
     fail:()=>reject(Error('simulated failure'))});
   }),
   acquire:()=>true,release:()=>{},disposeInstance:(_:unknown,e:Root)=>{assert(roots.delete(e.name));},
 };
 const v=createOriginalTownBirthForestCells({addChild:(e:Root)=>{assert(!roots.has(e.name));roots.set(e.name,e);}} as unknown as Args[0],
   pool as unknown as Args[1],()=>{errors++;},()=>now);
 const focus='original-town-forest-1-2-',visible=()=>[...roots.values()].filter(e=>e.name.startsWith(focus)&&e.enabled).map(e=>e.name);
 v.update(true,223,210,false);assert.equal(loads.length,1);
 assert.equal(loads[0]!.id,focus+'far');
 v.update(true,223,210,false);assert.equal(loads.length,1);
 loads[0]!.done();await next();assert.deepEqual(visible(),[]);
 v.update(true,223,210);assert.equal(loads.length,4);
 loads.slice(1).forEach(l=>l.done());await next();assert.deepEqual(visible(),[focus+'far']);
 v.update(true,214,210);assert.equal(loads.length,5);assert.equal(loads[4]!.id,focus+'near');
 v.update(true,204,210);loads[4]!.fail();await next();
 assert.equal(errors,1);assert.deepEqual(visible(),[focus+'far']);
 now=4999;v.update(true,204,210);assert.equal(loads.length,5);
 now=5000;v.update(true,204,210);assert.equal(loads.length,6);
 loads[5]!.done();await next();assert.deepEqual(visible(),[focus+'far']); // async never draws detail early
 v.update(true,204,210);assert.deepEqual(visible(),[focus+'near']);
 v.update(true,211,210);assert.deepEqual(visible(),[focus+'near']); // 19m in hysteresis
 v.update(true,219,210);assert.deepEqual(visible(),[focus+'far']);
 assert.equal([...roots.values()].filter(e=>e.enabled).length,4);
 v.update(true,214,210);assert.equal(loads.length,7);
 v.update(false,214,210);assert(loads[6]!.signal.aborted);assert.equal(roots.size,0);
 loads[6]!.done();await next();assert.equal(roots.size,0);
 v.update(true,223,210,false);assert.equal(loads.length,8);
 v.update(false,223,210,false);assert(loads[7]!.signal.aborted);
 loads[7]!.done();await next();assert.equal(roots.size,0);
 v.dispose();
});
