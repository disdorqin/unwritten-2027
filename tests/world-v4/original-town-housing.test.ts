import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {Application,NullGraphicsDevice,type Entity} from 'playcanvas';
import {ContainerRegistry} from '../../src/client/engine/assets/registry';
import {createOriginalTownHousing} from '../../src/client/engine/world/original-town-housing';
import pin from '../../src/shared/original-town-housing-pin.json';
test('recovered original district loads native instance colors and culls each exact cell; releases on leave',async()=>{
 const bytes=readFileSync('public'+pin.uri),oldFetch=globalThis.fetch;
 assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);assert.equal(pin.homes,52);
 const canvas={id:'housing-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),pool=new ContainerRegistry(app,0),errors:unknown[]=[];
 const lease=createOriginalTownHousing(app.root,pool,e=>errors.push(e));
 const previous=Object.fromEntries(['document','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 Object.defineProperty(globalThis,'document',{configurable:true,value:{baseURI:'http://fixture.invalid/'}});
 Object.defineProperty(globalThis,'location',{configurable:true,value:new URL('http://fixture.invalid/')});
 try{
  let fetched=0;globalThis.fetch=async uri=>{assert.equal(uri,pin.uri+'?v='+pin.sha256);fetched++;return new Response(Uint8Array.from(bytes));};
  lease.update(true);lease.update(true);
  for(let i=0;i<300&&!lease.isReady()&&!errors.length;i++)await delay(5);
  assert.deepEqual(errors,[]);assert(lease.isReady());assert.equal(fetched,1);
  const root=app.root.findByName('original-town-housing') as Entity;assert(root?.enabled);
  let draws=0,paths=0,instances=0,colorInstances=0;
  for(const component of root.findComponents('render')){
   const d=component.meshInstances?.[0];assert(d);
   if(!d.instancingData){paths++;continue;}
   assert(d.cull);draws++;instances+=d.instancingCount;
   assert(d.instancingData.vertexBuffer);if(d.instancingData.vertexBuffer.format.hasColor)colorInstances+=d.instancingCount;
  }
  assert.deepEqual({draws,paths,instances,colorInstances},{draws:pin.draws,paths:pin.paths,instances:pin.instances,colorInstances:pin.colorTints});
  lease.update(false);assert.equal(pool.residencyDiagnostics.liveInstances,0);
  assert.equal(app.root.findByName('original-town-housing'),null);
 }finally{lease.dispose();pool.clear();globalThis.fetch=oldFetch;for(const [key,value] of Object.entries(previous))if(value)Object.defineProperty(globalThis,key,value);else Reflect.deleteProperty(globalThis,key);app.destroy();}
});
