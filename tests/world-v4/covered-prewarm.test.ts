import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Texture,type Application} from 'playcanvas';
import {runCoveredPrewarm} from '../../src/client/engine/rendering/covered-prewarm';
import {RenderPipeline} from '../../src/client/engine/rendering/pipeline';

// Structural frame-loop regression only. Real native GPU/visual coverage is
// separately gated in instancing-pixels.test.mjs.
function fixture(){
 const material=(id:number)=>({id}),mesh={primitive:[{type:4}],vertexBuffer:{numBytes:128,format:{renderingHash:7}},indexBuffer:[{numBytes:48,format:1}]};
 const instances=[{material:material(1),mesh,visible:true,cull:true},{material:material(2),mesh,visible:true,cull:false},{material:material(3),mesh,visible:false,cull:true}];
 const draws:number[][]=[];
 const queue={onSubmittedWorkDone:()=>Promise.resolve(),writeBuffer:()=>{},writeTexture:()=>{}};
 const events=new EventEmitter();
 let inFrame=false;
 const host={
  scene:{layers:{layerList:[{enabled:true,meshInstancesSet:new Set(instances)}]},lighting:{shadowsEnabled:false},clusteredLightingEnabled:false,ambientLight:{},exposure:1},
  stats:{cpuRenderTime:1,drawCallCount:1},
  graphicsDevice:{isWebGPU:true,contextLost:false,wgpu:{queue},_drawCallsPerFrame:0},
  autoRender:true,renderNextFrame:false,
  on:(name:string,f:()=>void)=>events.on(name,f),off:(name:string,f:()=>void)=>events.off(name,f),
  render(){assert.equal(inFrame,true,'must never render outside host tick');draws.push(instances.flatMap((m,i)=>m.visible?[i]:[]));host.graphicsDevice._drawCallsPerFrame=draws.at(-1)!.length;queue.writeBuffer()},
  tick(){inFrame=true;try{if(host.autoRender||host.renderNextFrame){host.render();host.renderNextFrame=false}events.emit('frameend')}finally{inFrame=false}},
 };
 return {host,app:host as unknown as Application,instances,draws,events,queue};
}

test('covered Q2 bridge draws budgeted groups only inside existing frame loop and restores state',async(t)=>{
 let nextId=0;const frames=new Map<number,ReturnType<typeof setTimeout>>();
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>{const id=++nextId;frames.set(id,setTimeout(()=>{frames.delete(id);f(performance.now())},1));return id}});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:(id:number)=>{const timer=frames.get(id);if(timer)clearTimeout(timer);frames.delete(id)}});
 t.after(()=>{for(const timer of frames.values())clearTimeout(timer);Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 const {host,app,instances,draws,events,queue}=fixture(),original=host.render,writeBuffer=queue.writeBuffer;
 const state=instances.map(m=>[m.visible,m.cull]);
 const p=runCoveredPrewarm(app,{signal:new AbortController().signal,isLoadingCovered:()=>true,budget:{maxGroups:1},timeoutMs:2000});
 assert.equal(draws.length,0);host.tick();await Promise.resolve();host.tick();
 const r=await p;
 assert.deepEqual(draws,[[0],[1]]);
 assert.equal(r.groups,2);assert.equal(r.drain.status,'drained');
 assert.deepEqual(r.steps.map(s=>s.draws),[1,1]);
 assert.deepEqual(r.steps.map(s=>s.driver.upload.calls),[1,1]);
 assert.deepEqual(instances.map(m=>[m.visible,m.cull]),state);
 assert.equal(host.render,original);assert.equal(queue.writeBuffer,writeBuffer);
 assert.equal(host.autoRender,true);assert.equal(host.renderNextFrame,false);assert.equal(events.listenerCount('frameend'),0);
});
test('covered Q2 bridge separates texture upload and records actual driver-call sites and optional drain',async(t)=>{
 const {host,app,instances,draws,events,queue}=fixture();
 const raf=new Map<number,ReturnType<typeof setTimeout>>();let id=0;
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>{const key=++id;raf.set(key,setTimeout(()=>{raf.delete(key);f(performance.now())},1));return key}});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:(key:number)=>{const timer=raf.get(key);if(timer)clearTimeout(timer);raf.delete(key)}});
 const order:string[]=[];
 const texture=(size:number,pending:boolean)=>{
  const tex=Object.create(Texture.prototype) as Texture;
  Object.defineProperties(tex,{width:{value:size},height:{value:size},mipmaps:{value:false},_needsUpload:{value:pending,writable:true},_needsMipmapsUpload:{value:false,writable:true},upload:{value:()=>{assert.equal(draws.length,0);queue.writeTexture();order.push('upload:'+size);}}});
  return tex;
 };
 const big=texture(16,true),small=texture(4,false);
 Object.assign(instances[0].material,{diffuseMap:big,normalMap:small});
 Object.assign(instances[1].material,{diffuseMap:big});
 const original=host.render,write=queue.writeTexture,submit=queue.onSubmittedWorkDone;
 let fences=0;queue.onSubmittedWorkDone=()=>{fences++;return submit()};
 const timer=setInterval(()=>host.tick(),2);
 t.after(()=>{clearInterval(timer);for(const v of raf.values())clearTimeout(v);Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 const r=await runCoveredPrewarm(app,{signal:new AbortController().signal,isLoadingCovered:()=>true,budget:{maxGroups:1},textureBudget:{maxTextures:1},drainEachStep:true,timeoutMs:2000,onTextureStep:s=>order.push('texture-step:'+s.uploaded),onStep:s=>order.push('draw-step:'+s.groups)});
 clearInterval(timer);
 assert.deepEqual(r.textureSteps.map(s=>[s.uploaded,s.alreadyUploaded,s.driverSites.writeTextureCalls]),[[1,0,1],[0,1,0]]);
 assert.deepEqual(r.steps.map(s=>s.driverSites.writeBufferCalls),[1,1]);
 assert.deepEqual(order,['upload:16','texture-step:1','texture-step:0','draw-step:1','draw-step:1']);
 assert.equal(fences,4);assert.equal(r.drain.status,'drained');
 assert.equal(host.render,original);assert.equal(queue.writeTexture,write);assert.equal(events.listenerCount('frameend'),0);
});

test('covered texture stage cancellation does not issue upload or draw and restores original flags',async()=>{
 const {host,app,instances,draws,events}=fixture(),abort=new AbortController();
 const tex=Object.create(Texture.prototype) as Texture;
 let calls=0;Object.defineProperties(tex,{width:{value:8},height:{value:8},mipmaps:{value:false},_needsUpload:{value:true},upload:{value:()=>{calls++}}});
 Object.assign(instances[0].material,{diffuseMap:tex});
 const p=runCoveredPrewarm(app,{signal:abort.signal,isLoadingCovered:()=>true});
 abort.abort();host.tick();await assert.rejects(p);
 // The cancelled cover releases the original autoRender policy; the tick
 // after cancellation may be an ordinary render, not a prewarm draw.
 assert.equal(calls,0);assert.equal(events.listenerCount('frameend'),0);assert.equal(host.autoRender,true);
 assert.ok(draws.length<=1);
});

test('covered Q2 bridge cancels before render, rejects lost guard, and does not warm changed draw set',async()=>{
 for(const mode of ['abort','cover','scene'] as const){
  const {host,app,instances,draws,events}=fixture(),original=host.render,abort=new AbortController();
  let covered=true;
  const p=runCoveredPrewarm(app,{signal:abort.signal,isLoadingCovered:()=>covered,timeoutMs:2000});
  if(mode==='abort')abort.abort();else if(mode==='cover'){covered=false;host.tick()}else{host.scene.layers.layerList[0].meshInstancesSet.delete(instances[0]);host.tick()}
  await assert.rejects(p);assert.equal(draws.length,0);assert.equal(host.render,original);assert.equal(host.autoRender,true);assert.equal(events.listenerCount('frameend'),0);
 }
});

test('public Pipeline owns covered delta, ordinary warmup exclusion and quality-revision invalidation',async(t)=>{
 const {host,app,instances,events}=fixture();
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>setTimeout(()=>f(performance.now()),1)});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:clearTimeout});
 const pipeline=new RenderPipeline(app,{clusteredLighting:false,shadows:false,dayNight:false,weather:'none',backend:'test'});
 const camera={enabled:true,camera:{enabled:true}} as unknown as import('playcanvas').Entity;
 const common={signal:new AbortController().signal,isLoadingCovered:()=>true,timeoutMs:2000};
 const timer=setInterval(()=>host.tick(),1);
 t.after(()=>{clearInterval(timer);pipeline.destroy();Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 assert.equal((await pipeline.warmCoveredMountedDelta(common)).instances,2);
 assert.equal((await pipeline.warmCoveredMountedDelta(common)).steps.length,0);
 pipeline.invalidatePrewarmCoverage();
 assert.equal((await pipeline.warmCoveredMountedDelta(common)).instances,2);
 const guest={...instances[0],material:{id:91}};
 instances.push(guest);host.scene.layers.layerList[0].meshInstancesSet.add(guest);
 const pending=pipeline.warmCoveredMountedDelta(common);
 await assert.rejects(pipeline.warmCoveredMountedDelta(common),/idle covered host/);
 assert.equal((await pipeline.warmShaders([camera])).status,'skipped');
 pipeline.invalidatePrewarmCoverage();
 await assert.rejects(pending,/quality revision changed/);
 assert.equal((await pipeline.warmCoveredMountedDelta(common)).instances,3);
 assert.equal(host.autoRender,true);assert.equal(host.renderNextFrame,false);assert.equal(events.listenerCount('frameend'),0);
});

test('covered startup deadline cancels a stalled final full frame without leaving input-cover render flags',async(t)=>{
 const {host,app,instances,events}=fixture();
 for(const i of instances)i.visible=false;
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>setTimeout(()=>f(performance.now()),1)});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:clearTimeout});
 const pipeline=new RenderPipeline(app,{clusteredLighting:false,shadows:false,dayNight:false,weather:'none',backend:'test'});
 t.after(()=>{pipeline.destroy();Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 const camera={enabled:true,camera:{enabled:true}} as unknown as import('playcanvas').Entity;
 const p=pipeline.warmCoveredFirstTurn(camera,{signal:new AbortController().signal,isLoadingCovered:()=>true,timeoutMs:150});
 // No host ticks: an empty draw set can fence, but its final ordinary frame
 // must not wait forever if the browser suspends frame delivery.
 await assert.rejects(p,/deadline exceeded|timed out/);
 assert.equal(host.autoRender,true);assert.equal(host.renderNextFrame,false);assert.equal(events.listenerCount('frameend'),0);
});

test('mounted delta skips fenced instances, retries cancellation, and invalidates after device loss',async(t)=>{
 const {host,app,instances,draws,events}=fixture(), common={signal:new AbortController().signal,isLoadingCovered:()=>true,timeoutMs:2000};
 Object.assign(host.graphicsDevice,{on:events.on.bind(events)});
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>setTimeout(()=>f(performance.now()),1)});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:clearTimeout});
 t.after(()=>{Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 const run=async(mountedDelta:boolean)=>{const timer=setInterval(()=>host.tick(),1);try{return await runCoveredPrewarm(app,{...common,mountedDelta})}finally{clearInterval(timer)}};
 assert.equal((await run(false)).instances,2);
 const guest={...instances[0],material:{id:77}};
 host.scene.layers.layerList[0].meshInstancesSet.add(guest);instances.push(guest);
 const ac=new AbortController(),pending=runCoveredPrewarm(app,{...common,mountedDelta:true,signal:ac.signal});
 await assert.rejects(runCoveredPrewarm(app,common),/already running/);
 ac.abort();await assert.rejects(pending);
 assert.equal((await run(true)).instances,1);assert.deepEqual(draws.at(-1),[3]);
 assert.equal((await run(true)).steps.length,0);
 events.emit('devicelost');assert.equal((await run(true)).instances,3);
 assert.deepEqual(instances.map(i=>i.visible),[true,true,false,true]);
});

for(const late of ['last-draw','gpu-fence'] as const)test('streamed chunk mounted at '+late+' is drawn and fenced before startup returns',async t=>{
 const {host,app,instances,events,queue,draws}=fixture();
 let added=false,fences=0;
 const mount=()=>{if(added)return;added=true;const m={...instances[0]!,material:{id:91}};
  instances.push(m);host.scene.layers.layerList[0]!.meshInstancesSet.add(m);};
 queue.onSubmittedWorkDone=()=>{fences++;if(late==='gpu-fence')mount();return Promise.resolve();};
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>setTimeout(()=>f(performance.now()),1)});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:clearTimeout});
 const timer=setInterval(()=>host.tick(),2);
 t.after(()=>{clearInterval(timer);Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 const r=await runCoveredPrewarm(app,{signal:new AbortController().signal,isLoadingCovered:()=>true,budget:{maxGroups:4},timeoutMs:300,onStep:()=>{if(late==='last-draw')mount();}});
 assert.deepEqual(draws,[[0,1],[3]]);assert.equal(r.groups,3);assert.equal(r.instances,3);assert.equal(r.uncoveredAtEnd,0);
 assert.equal(r.steps.reduce((n,s)=>n+s.groups,0),3);assert.equal(r.drain.status,'drained');assert(fences>=(late==='gpu-fence'?2:1));
 assert.equal(events.listenerCount('frameend'),0);assert.equal(host.autoRender,true);
});

test('arrivals during the final fence submit a real covered draw or abort cleanly',async(t)=>{
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>setTimeout(()=>f(performance.now()),1)});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:clearTimeout});
 t.after(()=>{Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 for(const cancel of [false,true]){
  const {app,host,instances,queue,events,draws}=fixture(),ac=new AbortController();
  let fences=0;
  queue.onSubmittedWorkDone=()=>{
   if(++fences===1){
    const late={...instances[0],material:{id:99}};
    instances.push(late);host.scene.layers.layerList[0].meshInstancesSet.add(late);
    if(cancel)setTimeout(()=>ac.abort(),2);
   }
   return Promise.resolve();
  };
  const timer=setInterval(()=>{if(!cancel||!fences)host.tick()},1);
  try{
   const p=runCoveredPrewarm(app,{signal:ac.signal,isLoadingCovered:()=>true,timeoutMs:500});
   if(cancel)await assert.rejects(p,(e:Error)=>e.name==='AbortError');
   else{const r=await p;assert.equal(r.instances,3);assert.ok(draws.some(row=>row.includes(3)));assert.equal(r.uncoveredAtEnd,0);assert.ok(fences>=2);}
   assert.equal(events.listenerCount('frameend'),0);assert.equal(host.autoRender,true);
  }finally{clearInterval(timer)}
 }
});

test('explicit mobile covered cap bounds every cheap draw step without dropping any group',async(t)=>{
 const {host,app,instances}=fixture();
 for(let i=0;i<9;i++){const m={...instances[0],material:{id:90+i}};instances.push(m);host.scene.layers.layerList[0].meshInstancesSet.add(m);}
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>setTimeout(()=>f(performance.now()),1)});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:clearTimeout});
 const timer=setInterval(()=>host.tick(),1);
 t.after(()=>{clearInterval(timer);Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 const result=await runCoveredPrewarm(app,{strictGroupBudget:true,budget:{maxGroups:2},signal:new AbortController().signal,isLoadingCovered:()=>true,timeoutMs:2000});
 assert.equal(result.instances,11);
 assert.equal(result.steps.reduce((n,s)=>n+s.groups,0),11);
 assert.ok(result.steps.every(s=>s.groups<=2));
 assert.equal(result.drain.status,'drained');
});

for(const late of ['next-draw','gpu-fence'] as const)test('startup replaces a retired draw at '+late+' without repeating a surviving group',async t=>{
 const {host,app,instances,draws,events,queue}=fixture();
 host.render=function(){const live=host.scene.layers.layerList[0]!.meshInstancesSet;
  draws.push(instances.flatMap((m,i)=>m.visible&&live.has(m)?[i]:[]));host.graphicsDevice._drawCallsPerFrame=draws.at(-1)!.length;};
 let replaced=false,fenced=0;
 const replace=()=>{
  if(replaced)return;replaced=true;
  const live=host.scene.layers.layerList[0]!.meshInstancesSet;
  live.delete(instances[1]!);
  const next={...instances[0]!,material:{id:92}};
  instances.push(next);live.add(next);
 };
 queue.onSubmittedWorkDone=()=>{fenced++;if(late==='gpu-fence')replace();return Promise.resolve();};
 Object.defineProperty(globalThis,'requestAnimationFrame',{configurable:true,value:(f:FrameRequestCallback)=>setTimeout(()=>f(performance.now()),1)});
 Object.defineProperty(globalThis,'cancelAnimationFrame',{configurable:true,value:clearTimeout});
 const timer=setInterval(()=>host.tick(),2);
 t.after(()=>{clearInterval(timer);Reflect.deleteProperty(globalThis,'requestAnimationFrame');Reflect.deleteProperty(globalThis,'cancelAnimationFrame')});
 const r=await runCoveredPrewarm(app,{signal:new AbortController().signal,isLoadingCovered:()=>true,
  rebaseStartupDraws:true,budget:{maxGroups:1},strictGroupBudget:true,timeoutMs:400,
  onStep:()=>{if(late==='next-draw')replace();}});
 assert.deepEqual(draws,late==='next-draw'?[[0],[3]]:[[0],[1],[3]],
  'never redraw a surviving warmed group or submit a retired group again');
 assert.ok(fenced>=(late==='gpu-fence'?2:1));
 assert.equal(r.instances,2);assert.equal(r.retiredInstances,1);
 assert.equal(r.uncoveredAtEnd,0);assert.equal(r.drain.status,'drained');assert.ok(fenced>=1);
 assert.equal(events.listenerCount('frameend'),0);assert.equal(host.autoRender,true);
});
