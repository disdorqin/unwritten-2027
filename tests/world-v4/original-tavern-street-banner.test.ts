import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import pin from '../../src/shared/original-tavern-street-banner-pin.json';
import {VerifiedTexturePool} from '../../src/client/engine/assets/verified-texture-pool';

test('original tavern cloth resolves the exact existing browser atlas, never an unpinned legacy PNG',async()=>{
  const model=readFileSync('public'+pin.visual.uri);
  const atlas=readFileSync('assets-source/world-v4/legacy'+pin.atlas.uri.slice('/vertical-slice'.length));
  const gltf=JSON.parse(model.toString());
  const files=new Map([[pin.visual.uri,model],[pin.atlas.uri,atlas]]),seen:string[]=[];
  const input=[{...pin.visual,kind:'V' as const},{...pin.atlas,kind:'V' as const}];
  assert.throws(()=>new VerifiedTexturePool([input[0]!,{...input[1]!,sha256:'f'.repeat(64)}]),/invalid verified/);
  assert.throws(()=>new VerifiedTexturePool([input[0]!,{...input[1]!,uri:input[1]!.uri+'.bak'}]),/invalid verified/);
  const previous=Object.fromEntries(['document','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)])),oldFetch=globalThis.fetch;
  Object.defineProperty(globalThis,'document',{configurable:true,value:{baseURI:'http://fixture.invalid/'}});
  Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('http://fixture.invalid/')});
  try{
    globalThis.fetch=async uri=>{
      const [path,validator]=String(uri).split('?v=');
      const bytes=files.get(path!),approved=input.find(p=>p.uri===path);
      assert(bytes&&approved&&validator===approved.sha256);
      seen.push(path!);
      return new Response(Uint8Array.from(bytes));
    };
    const pool=new VerifiedTexturePool(input),task=new AbortController();
    const prepared=await pool.prepare({assetId:'original-tavern-street-banner',uri:pin.visual.uri,
      contentHash:pin.visual.sha256,byteLength:pin.visual.bytes,verifiedPins:input},task.signal);
    assert(prepared);
    try{
      assert.deepEqual(seen,[pin.visual.uri,pin.atlas.uri]);
      const uri=prepared.imageUrl(gltf.images[0].uri);
      assert(uri.startsWith('blob:'));
      assert.equal(prepared.hashes.get(uri),pin.atlas.sha256);
      assert.equal(gltf.accessors[0].count,4);assert.equal(gltf.accessors[2].count,6);
      assert.equal(gltf.samplers[0].minFilter,9987);assert(gltf.materials[0].extensions.KHR_materials_unlit);
    }finally{prepared.dispose();}
  }finally{
    globalThis.fetch=oldFetch;
    for(const [k,v] of Object.entries(previous))if(v)Object.defineProperty(globalThis,k,v);else Reflect.deleteProperty(globalThis,k);
  }
});
