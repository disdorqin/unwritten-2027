import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {Application,NullGraphicsDevice,type Entity,type StandardMaterial} from 'playcanvas';
import {ContainerRegistry} from '../../src/client/engine/assets/registry';
import {createOriginalTownStreetscape} from '../../src/client/engine/world/original-town-streetscape';
import pin from '../../src/shared/original-town-streetscape-pin.json';
import eastPin from '../../src/shared/original-clocktower-east-lanterns-pin.json';

test('pinned streetscape loads native instanced colors and culls original terrain-aligned batches',async()=>{
  assert.deepEqual(pin.excludedEast,eastPin.counts);
  const bytes=readFileSync('public'+pin.uri),oldFetch=globalThis.fetch;
  const canvas={id:'street-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
  const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
  const pool=new ContainerRegistry(app,0),errors:unknown[]=[];
  const lease=createOriginalTownStreetscape(app.root,pool,e=>errors.push(e));
  const previous=Object.fromEntries(['document','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  Object.defineProperty(globalThis,'document',{configurable:true,value:{baseURI:'http://fixture.invalid/'}});
  Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('http://fixture.invalid/')});
  let fetched=0;
  try{
    globalThis.fetch=async uri=>{assert.equal(uri,pin.uri+'?v='+pin.sha256);fetched++;return new Response(Uint8Array.from(bytes));};
    lease.update(true);lease.update(true);
    for(let i=0;i<300&&!lease.isReady()&&!errors.length;i++)await delay(5);
    assert.deepEqual(errors,[]);
    const root=app.root.findByName('original-town-streetscape') as Entity;
    assert(root?.enabled);assert.equal(fetched,1);
    let draws=0,instances=0,glow=0;
    const bounds:Readonly<Record<string,number[]>>=pin.batchBounds;
    for(const component of root.findComponents('render'))for(const draw of component.meshInstances??[]){
      draws++;instances+=draw.instancingCount;
      const material=draw.material as StandardMaterial;
      if(!material.useLighting){assert(material.emissiveVertexColor);glow+=draw.instancingCount;}
      else assert(material.diffuseVertexColor);
      assert(draw.instancingData?.vertexBuffer?.format.hasColor);
      assert(draw.cull);assert(draw.aabb.halfExtents.length()>0);
      const box=bounds[component.entity.name]!;
      assert(Math.abs(draw.aabb.getMin().x-box[0]!)<0.001);
      assert(Math.abs(draw.aabb.getMax().z-box[5]!)<0.001);
    }
    assert.deepEqual({draws,instances,glow},{draws:pin.draws,instances:pin.instances,glow:pin.glow});
    lease.update(false);
    assert.equal(pool.residencyDiagnostics.liveInstances,0);
    assert.equal(app.root.findByName(root.name),null);
  }finally{
    lease.dispose();pool.clear();globalThis.fetch=oldFetch;
    for(const [k,v] of Object.entries(previous))if(v)Object.defineProperty(globalThis,k,v);else Reflect.deleteProperty(globalThis,k);
    app.destroy();
  }
});
