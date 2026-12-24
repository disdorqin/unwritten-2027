import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {ADDRESS_REPEAT,Asset,FILTER_NEAREST,FILTER_NEAREST_MIPMAP_LINEAR,NullGraphicsDevice,PIXELFORMAT_SRGBA8,Texture} from 'playcanvas';
import {minifyVerifiedFrontRidgeGrain} from '../../src/client/engine/assets/original-front-ridge-grain';
import {makeFrontRidgePixelTexture} from '../../tools/voxel-tavern/town-blockout/town-front-ridge-surface';
import {NearestFilter,RepeatWrapping} from 'three';

test('compiled front ridge and original production nearest match; optional mip filter leaves magnified texels and other assets alone',()=>{
  const model='/models/world-v4/legacy/original-front-ridge-r1/d-r30-ridge-0-334-6ae13b36110f7afe.glb';
  const grain=model.slice(0,model.lastIndexOf('/')+1)+'grain.png';
  const sha=(f:Buffer)=>createHash('sha256').update(f).digest('hex');
  const glb=readFileSync('public'+model),png=readFileSync('public'+grain);
  const source=makeFrontRidgePixelTexture();
  assert.deepEqual([source.image.width,source.image.height,source.minFilter,source.magFilter,
    source.generateMipmaps,source.wrapS,source.wrapT],[32,32,NearestFilter,NearestFilter,false,RepeatWrapping,RepeatWrapping]);
  const json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());
  assert.deepEqual(json.samplers,[{magFilter:9728,minFilter:9728,wrapS:10497,wrapT:10497}]);
  assert.equal(json.images[0].uri,'grain.png');
  assert.equal(png.length,2912);
  const key={uri:model,contentHash:sha(glb),byteLength:glb.length,
    verifiedPins:[{uri:model,sha256:sha(glb),bytes:glb.length},{uri:grain,sha256:sha(png),bytes:png.length}]};
  const dev=new NullGraphicsDevice();
  const texture=new Texture(dev,{width:32,height:32,mipmaps:false,minFilter:FILTER_NEAREST,magFilter:FILTER_NEAREST,
    addressU:ADDRESS_REPEAT,addressV:ADDRESS_REPEAT,format:PIXELFORMAT_SRGBA8});
  const data=texture.lock() as Uint8Array;
  data.set(source.image.data);
  texture.unlock();
  const a=new Asset('grain','texture',{url:'blob:verified-grain'});a.resource=texture;
  const hashes=new Map([['blob:verified-grain',sha(png)]]);
  try{
    assert.equal(minifyVerifiedFrontRidgeGrain({textures:[a]},{...key,uri:'/models/another.glb'},hashes),false);
    assert.equal(minifyVerifiedFrontRidgeGrain({textures:[a]},key,new Map()),false);
    assert.equal(minifyVerifiedFrontRidgeGrain({textures:[a]},{...key,verifiedPins:key.verifiedPins.slice(0,1)},hashes),false);
    assert.equal(texture.minFilter,FILTER_NEAREST);assert.equal(texture.mipmaps,false);
    assert.equal(minifyVerifiedFrontRidgeGrain({textures:[a]},key,hashes),true);
    assert.deepEqual([texture.minFilter,texture.magFilter,texture.mipmaps,texture.addressU,texture.addressV,texture.numLevels],
      [FILTER_NEAREST_MIPMAP_LINEAR,FILTER_NEAREST,true,ADDRESS_REPEAT,ADDRESS_REPEAT,6]);
    assert.deepEqual(texture.lock(),source.image.data,'base-level texels remain bitwise original');
    texture.unlock();
  }finally{source.dispose();texture.destroy();dev.destroy();}
});
