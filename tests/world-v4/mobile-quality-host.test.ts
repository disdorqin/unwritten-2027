import assert from 'node:assert/strict';
import test from 'node:test';
import type {Application} from 'playcanvas';
import {createMobileQuality,mobileCoveredLimits} from '../../src/client/engine/rendering/mobile-quality';
import {FrameSampler,RenderPipeline} from '../../src/client/engine/rendering/pipeline';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';

const facts={webgpu:false,webgl2:true,softwareRenderer:true,coarsePointer:true,
  hardwareConcurrency:4,deviceMemoryGb:2,maxTextureSize:4096,screenWidth:390,screenHeight:844,devicePixelRatio:3} as const;
test('Q2 quality uses real draw cadence, nonoverlapping windows, scale before 30 and paired headroom before 60',()=>{
  const applied:number[]=[];
  assert.equal(createMobileQuality({}, {applyScale:()=>assert.fail('unknown tier must not apply')}).controller,undefined);
  const q=createMobileQuality(facts,{applyScale:s=>applied.push(s)}).controller!;
  assert.equal(q.diagnostics().tier,'low');
  assert.deepEqual(mobileCoveredLimits(q.budget,{}),{strictGroupBudget:true,budget:{maxGroups:2,maxBytes:500000},textureBudget:{maxTextures:4,maxBytes:500000}});
  assert.deepEqual(mobileCoveredLimits(q.budget,{budget:{maxGroups:1,maxBytes:200000}}).budget,{maxGroups:1,maxBytes:200000});
  let now=0;
  const tick=(dt:number,phase:'active'|'loading'|'hidden'|'recovering'='active',workMs?:number)=>{
    now+=dt;const rendered=q.shouldDraw(now);q.observe({phase,rendered,t:now,frameMs:dt,workMs});return rendered;
  };
  let draws=0;
  for(let i=0;i<180;i++)if(tick(1000/90))draws++;
  assert.ok(draws>=118&&draws<=122, String(draws));
  assert.equal(q.diagnostics().target,60);
  for(let i=0;i<900;i++)tick(33.333);
  assert.equal(q.diagnostics().scale,.5);
  assert.equal(q.diagnostics().target,30);
  const slowState=q.diagnostics();
  for(let i=0;i<120;i++)tick(1000/60,'hidden');
  assert.deepEqual(q.diagnostics(),slowState);
  for(let i=0;i<900;i++)tick(1000/60);
  assert.equal(q.diagnostics().target,30,'vsync or skipped updates are not paired work proof');
  for(let i=0;i<1800;i++)tick(1000/60,'active',5);
  assert.equal(q.diagnostics().target,60);
  assert.ok(applied.every(s=>s>=.5&&s<=1));
  q.dispose();
});

test('public pipeline pacing preserves host update, explicit draws, loading and teardown',()=>{
  const listeners=new Map<string,Set<()=>void>>();
  const on=(e:string,f:()=>void)=>{let s=listeners.get(e);if(!s)listeners.set(e,s=new Set());s.add(f);};
  const off=(e:string,f:()=>void)=>listeners.get(e)?.delete(f);
  const fire=(e:string)=>{for(const f of [...(listeners.get(e)??[])])f();};
  let resized=0,updates=0,draws=0,now=0,active=true;
  const device={maxPixelRatio:1,renderer:'SwiftShader',_drawCallsPerFrame:1};
  const app={graphicsDevice:device,scene:{lighting:{}},autoRender:true,renderNextFrame:false,
    stats:{frameTime:1000/120,cpuUpdateTime:2,cpuRenderTime:4},on,off,updateCanvasSize:()=>resized++};
  const pc=app as unknown as Application;
  const pipeline=new RenderPipeline(pc,{clusteredLighting:true,shadows:true,dayNight:false,weather:'none',backend:'webgl2'});
  const sampler=new FrameSampler(pc);
  on('update',()=>updates++);
  let cache={maxIdleContainers:12,maxIdleBytes:64*1024*1024};
  const cacheRegistry={cacheLimits:()=>({...cache}),setCacheLimits:(v:Partial<typeof cache>)=>{cache={...cache,...v};}};
  const lodPlanner=new ChunkStreamPlanner();
  const install=pipeline.installMobileQuality(sampler,{facts,active:()=>active,now:()=>now,cacheRegistry,lodPlanner});
  assert.equal(device.maxPixelRatio,.85);
  assert.deepEqual(cache,{maxIdleContainers:64,maxIdleBytes:12*1024*1024});
  assert('budgetWiring' in install);
  assert.equal(install.budgetWiring.items.cache.status,'verified');
  assert.equal(install.budgetWiring.items.lod.status,'verified');assert.equal(lodPlanner.visualDistanceScale(),.7);
  const frame=()=>{now+=1000/120;fire('update');
    if(app.autoRender||app.renderNextFrame){draws++;fire('postrender');app.renderNextFrame=false;}
    fire('frameend');};
  for(let i=0;i<120;i++)frame();
  assert.equal(updates,120);assert.ok(draws>=59&&draws<=61,String(draws));assert.equal(app.autoRender,true);
  const cadence=sampler.summarize('webgl2',true).displayCadence;
  assert.equal(cadence.rendered,draws);assert.equal(cadence.skipped,120-draws);
  assert.ok(cadence.fps!==null&&Math.abs(cadence.fps-60)<1,JSON.stringify(cadence));
  assert.ok(cadence.p95Ms!==null&&Math.abs(cadence.p95Ms-1000/60)<.01);
  const previous=draws;
  active=false;app.autoRender=false;app.renderNextFrame=true;frame();
  assert.equal(draws,previous+1);assert.equal(app.autoRender,false);
  active=true;app.autoRender=true;
  const endLoading=sampler.beginLoading();const loadingDraws=draws;for(let i=0;i<12;i++)frame();
  assert.equal(draws-loadingDraws,12);endLoading();
  assert.ok(resized>=1);
  pipeline.destroy();assert.equal(device.maxPixelRatio,1);assert.equal(app.autoRender,true);
  assert.deepEqual(cache,{maxIdleContainers:12,maxIdleBytes:64*1024*1024});assert.equal(lodPlanner.visualDistanceScale(),1);
  assert.equal(listeners.get('update')?.size,1);
  sampler.destroy();
  assert.equal(listeners.get('postrender')?.size,0);assert.equal(listeners.get('frameend')?.size,0);
  assert.ok(install.controller);
});

test('formal original-quality floor prevents sub-CSS blur and still reduces pacing',()=>{
  const applied:number[]=[];
  const q=createMobileQuality(facts,{applyScale:s=>applied.push(s)},1).controller!;
  assert.equal(q.diagnostics().scale,1);
  let now=0;
  for(let i=0;i<960;i++){now+=33.333;q.observe({phase:'active',rendered:q.shouldDraw(now),t:now,frameMs:33.333});}
  assert.equal(q.diagnostics().scale,1);
  assert.equal(q.diagnostics().target,30);
  assert.deepEqual(applied,[1]);
  const balanced=createMobileQuality(facts,{applyScale:()=>{}},1/1.5).controller!;
  assert.equal(balanced.diagnostics().scale,.85);
  now=0;
  for(let i=0;i<1800;i++){now+=40;balanced.observe({phase:'active',rendered:balanced.shouldDraw(now),t:now,frameMs:40});}
  assert.ok(balanced.diagnostics().scale>=1/1.5);
});
