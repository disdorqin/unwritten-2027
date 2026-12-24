import {test} from 'node:test';
import assert from 'node:assert/strict';
import {StandardMaterial,type Entity} from 'playcanvas';
import {createSkyTerrainMaterialPort} from '../../../src/client/engine/assets/sky-terrain-material';
test('pinned old sky diffuse vertex colors replace just the shared metallic fallback once per container',()=>{
 const m=new StandardMaterial();m.name='defaultGlbMaterial-flatShaded';m.useMetalness=true;m.metalness=1;m.diffuseVertexColor=true;
 const explicit=m.clone();explicit.name='authored metal';const root=(mat:StandardMaterial,hasColor=true)=>{
  const mi={mesh:{vertexBuffer:{format:{hasColor}}},material:mat};
  return {mi,entity:{findComponents:()=>[{meshInstances:[mi]}]} as unknown as Entity};
 };
 const key={uri:'/models/world-v4/sky/residential-island-main-link-v2/terrain-0-0.glb?v='+'a'.repeat(64),contentHash:'a'.repeat(64)};
 const port=createSkyTerrainMaterialPort(key),a=root(m),b=root(m),c=root(explicit),d=root(m,false);
 port.apply(a.entity);port.apply(b.entity);port.apply(c.entity);port.apply(d.entity);
 assert.notEqual(a.mi.material,m);assert.equal(a.mi.material,b.mi.material);
 assert.equal(a.mi.material.metalness,0);assert.equal(a.mi.material.useMetalness,false);assert.equal(a.mi.material.diffuseVertexColor,true);
 assert.equal(a.mi.material.specularVertexColor,false);assert.equal(m.metalness,1);assert.equal(m.useMetalness,true);
 assert.equal(c.mi.material,explicit);assert.equal(d.mi.material,m);
 for(const invalid of [{...key,contentHash:undefined},{...key,contentHash:'b'.repeat(64)},{...key,uri:'/models/world-v4/sky/academy-full-v1/armillary.glb'}]){
  const x=root(m),p=createSkyTerrainMaterialPort(invalid);p.apply(x.entity);assert.equal(x.mi.material,m);p.destroy();
 }
 port.destroy();port.destroy();m.destroy();explicit.destroy();
});
