import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// Same real formal host, no seeded identity, no fake support or skipped assets.
// CDP imposes network throughput, not a claim about a particular user's ISP.
test('P0 ordinary cold entry at 4 Mbit/s certifies the spatial birth V/S and input',async({page})=>{
 test.setTimeout(115000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Network.enable');
 const normalNetwork=process.env.A_P0_NORMAL==='1';
 if(!normalNetwork)await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:500000,uploadThroughput:500000,connectionType:'cellular4g'});
 await page.addInitScript(()=>performance.setResourceTimingBufferSize(3000));
 // Formal automated input checks must use keyboard/drag fallback; never lock
 // the desktop pointer in this isolated QA page.
 await page.addInitScript(()=>{Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{configurable:true,value:()=>Promise.reject(new Error('pointer lock disabled in isolated QA'))});});
 // Measure browser-visible GL upload submission time separately from Resource
 // Timing and the host's scene transaction. This measures JS->driver call wall
 // time only; it is not a claim about completion in the GPU process.
 await page.addInitScript(()=>{
  const w=window as any;w.__uw4StartupGpuUpload={calls:0,cpuMs:0,sites:{}};
  const names=['bufferData','bufferSubData','texImage2D','texSubImage2D','texImage3D','texSubImage3D','compressedTexImage2D','compressedTexSubImage2D'];
  for(const ctor of [WebGLRenderingContext,WebGL2RenderingContext])for(const name of names){
   const proto=ctor.prototype,original=(proto as any)[name];if(typeof original!=='function')continue;
   (proto as any)[name]=function(this:unknown,...args:unknown[]){const t=performance.now();try{return original.apply(this,args)}finally{const s=w.__uw4StartupGpuUpload;s.calls++;s.cpuMs+=performance.now()-t;s.sites[name]=(s.sites[name]??0)+1}};
  }
  const queue=(globalThis as any).GPUQueue;
  if(queue?.prototype)for(const name of ['writeBuffer','writeTexture','copyExternalImageToTexture']){
   const proto=queue.prototype,original=proto[name];if(typeof original!=='function')continue;
   proto[name]=function(this:unknown,...args:unknown[]){const t=performance.now();try{return original.apply(this,args)}finally{const s=w.__uw4StartupGpuUpload;s.calls++;s.cpuMs+=performance.now()-t;s.sites[name]=(s.sites[name]??0)+1}};
  }
 });
 const errors:string[]=[],httpErrors:string[]=[],encodings:Record<string,string|undefined>={};
 let heldTavernRequest=false,tavernAbortAt:number|undefined,tavernAbortResolve!:()=>void;
 const tavernAborted=new Promise<void>(r=>tavernAbortResolve=r);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{const path=new URL(r.url()).pathname;if(r.status()>=400&&!path.endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+path);if(path.endsWith('.glb')||path.startsWith('/assets/')&&path.endsWith('.js'))encodings[path]=r.headers()['content-encoding'];});
 const state=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s?.presence)return null;
  const p=s.sim.pose,d=s.presence.currentDomain,c=s.loader.report().chunks;
  const nav=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
  const terrain=s.host.app.root.findByName('original-town-ground-visual');
  return {at:performance.now(),navigation:{responseEnd:nav.responseEnd,domInteractive:nav.domInteractive,domContentLoaded:nav.domContentLoadedEventEnd,load:nav.loadEventEnd,transfer:nav.transferSize,encoded:nav.encodedBodySize,decoded:nav.decodedBodySize},bootResources:performance.getEntriesByType('resource').filter((r:any)=>/\.(js|wasm)(\?|$)/.test(r.name)).map((r:any)=>({path:new URL(r.name).pathname,encoded:r.encodedBodySize,decoded:r.decodedBodySize,ms:r.duration})),backend:s.host.backend,cover:!document.getElementById('loading-cover')!.hidden,gate:s.startupViewGate,prewarm:s.startupPrewarm?{status:s.startupPrewarm.status,steps:s.startupPrewarm.steps,wallMs:s.startupPrewarm.wallMs,error:s.startupPrewarm.error}:null,shaderWarmup:s.shaderWarmup?{status:s.shaderWarmup.status,draws:s.shaderWarmup.draws,renderCpuMs:s.shaderWarmup.renderCpuMs}:null,connection:s.presence.currentStatus,pose:{...p},input:{active:s.input.state.active,pointerLocked:s.input.pointerLocked},
   chunks:c.filter((x:any)=>x.domainId==='town').map((x:any)=>({id:x.chunkId,state:x.state,entities:x.runtime.sceneEntities})),
   support:!!s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}),terrain:terrain?.enabled===true&&terrain.children.length>0,
   transfer:performance.getEntriesByType('resource').filter((r:any)=>r.name.includes('/vertical-slice/')&&r.name.split('?')[0].endsWith('.glb')).map((r:any)=>({path:new URL(r.name).pathname,encoded:r.encodedBodySize,decoded:r.decodedBodySize,ms:r.duration})),
   assetStages:s.containers.assetStageHistory,decodedResidency:s.containers.decodedResidencyDiagnostics,mountStages:s.loader.mountStageHistory,
   frameBudget:s.streaming.frameBudgetSummary,lastFrameBudget:s.streaming.lastFrameBudgetResult,gpuUpload:(window as any).__uw4StartupGpuUpload};
 });
 if(process.env.A_P0_HOLD_TAVERN==='1')await page.route(/Scene_tavern-local\.glb/,async route=>{
  heldTavernRequest=true;
  await new Promise(r=>setTimeout(r,7000));
  tavernAbortAt=(await state().catch(()=>null))?.at;
  await route.abort('failed');tavernAbortResolve();
 });
 let evidence:any={networkMode:normalNetwork?'normal':'4mbit-60ms',limitBytesPerSecond:normalNetwork?null:500000,latencyMs:normalNetwork?null:60};const gateTimeline:any[]=[];
 try{
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const s=await state();if(s&&gateTimeline.at(-1)?.gate!==s.gate)gateTimeline.push({at:s.at,gate:s.gate,support:s.support,terrain:s.terrain,prewarm:s.prewarm,shaderWarmup:s.shaderWarmup});return !!(s&&s.connection==='connected'&&!s.cover&&s.support&&s.terrain&&s.chunks.some((x:any)=>x.id==='town-street'&&x.state==='mounted'&&x.entities>0));},{timeout:90000,intervals:[500]}).toBe(true);
  evidence.ready=await state();
  if(process.env.A_P0_HOLD_TAVERN==='1'){
   await Promise.race([tavernAborted,new Promise<void>(r=>setTimeout(r,15000))]);
   evidence.remoteFailure={requested:heldTavernRequest,abortAt:tavernAbortAt,chunk:(await state())?.chunks.find((x:any)=>x.id==='town-core-tavern-captured')};
   expect(heldTavernRequest).toBe(true);expect(tavernAbortAt).toBeGreaterThan(evidence.ready.at);
   expect(evidence.ready.support).toBe(true);expect(evidence.ready.chunks.some((x:any)=>x.id==='town-street'&&x.state==='mounted')).toBe(true);
   await expect.poll(async()=>{const c=(await state())?.chunks.find((x:any)=>x.id==='town-core-tavern-captured');return c?.state;},{timeout:15000}).toBe('blocked');
   evidence.remoteFailure.chunk=(await state())?.chunks.find((x:any)=>x.id==='town-core-tavern-captured');
  }
  const townWalkShards=Object.entries(encodings).filter(([path])=>path.startsWith('/vertical-slice/glb/town-walk-subtrees/')&&path.endsWith('.glb'));
  expect(townWalkShards.length).toBeGreaterThan(0);
  expect(encodings['/vertical-slice/glb/town-walk-subtrees/clocktower-1.glb']).toBe('gzip');
  const clientBundle=Object.entries(encodings).find(([path])=>path.startsWith('/assets/v4-slice-')&&path.endsWith('.js'));
  expect(clientBundle?.[1]).toBe('gzip');
  expect(evidence.ready.mountStages.some((x:any)=>x.chunkId==='town-street'&&x.stage==='support-ready')).toBe(true);
  expect(evidence.ready.mountStages.some((x:any)=>x.chunkId==='town-street'&&x.stage==='tier-build-ready')).toBe(true);
  expect(evidence.ready.mountStages.some((x:any)=>x.chunkId==='town-street'&&x.stage==='scene-commit')).toBe(true);
  expect(evidence.ready.assetStages.some((x:any)=>x.stage==='post-response-container')).toBe(true);
  expect(evidence.ready.assetStages.filter((x:any)=>x.stage==='instantiate').every((x:any)=>Number.isSafeInteger(x.bytes)&&x.bytes>0)).toBe(true);
  expect(evidence.ready.decodedResidency.limits.gpuEstimatedBytes).toBeGreaterThan(0);
  expect(evidence.ready.decodedResidency.gpuEstimatedBytes).toBeLessThanOrEqual(evidence.ready.decodedResidency.limits.gpuEstimatedBytes);
  expect(evidence.ready.decodedResidency.retainedBufferBytes).toBeLessThanOrEqual(evidence.ready.decodedResidency.limits.retainedBufferBytes);
  expect(evidence.ready.gpuUpload).toMatchObject({calls:expect.any(Number),cpuMs:expect.any(Number)});
  await page.screenshot({path:resolve(out,'p0-cold-first-frame.png')});
  await expect(page.locator('#desktop-enter')).toBeEnabled();
  await page.locator('#desktop-enter').click();await page.keyboard.down('w');await page.waitForTimeout(650);await page.keyboard.up('w');
  evidence.play=await state();evidence.gateTimeline=gateTimeline;
  expect(evidence.play.input.pointerLocked).toBe(false);
  expect(Math.hypot(evidence.play.pose.east-evidence.ready.pose.east,evidence.play.pose.north-evidence.ready.pose.north)).toBeGreaterThan(.25);
  expect(evidence.play.support).toBe(true);
  await page.evaluate(()=>{
   const g=window as any,start=performance.now(),rows:{height:number;grounded:boolean}[]=[];
   g.__p0JumpFrames=rows;
   const tick=()=>{const p=g.__uw4Slice.sim.pose;rows.push({height:p.height,grounded:p.grounded});if(performance.now()-start<1800)requestAnimationFrame(tick);};
   requestAnimationFrame(tick);
  });
  await page.keyboard.press('Space');
  await expect.poll(()=>page.evaluate(()=>((window as any).__p0JumpFrames as {grounded:boolean}[]).some(p=>!p.grounded))).toBe(true);
  await expect.poll(()=>page.evaluate(()=>((window as any).__p0JumpFrames as {grounded:boolean}[]).at(-1)?.grounded)).toBe(true);
  evidence.jump=await page.evaluate(()=> (window as any).__p0JumpFrames as {height:number;grounded:boolean}[]);
  expect(Math.max(...evidence.jump.map((p:{height:number})=>p.height))-evidence.play.pose.height).toBeGreaterThan(.4);
  if(process.env.A_P0_BOUNDARY==='1'){
   const boundarySamples:any[]=[];await page.keyboard.down('w');
   try{for(let i=0;i<300;i++){const sample=await page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.sim.pose,hit=s.support.query({domainId:s.presence.currentDomain,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}),atHit=hit?{east:p.east,north:p.north,radius:.27,standH:hit.topH,supportHeight:hit.topH}:null,atPose={east:p.east,north:p.north,radius:.27,standH:p.height,supportHeight:p.height};return {east:p.east,north:p.north,height:p.height,owner:hit?.canonicalId,topH:hit?.topH,ownerBodyBlocked:atHit?s.support.bodyBlocked(atHit):null,playerBodyBlocked:s.support.bodyBlocked(atPose),blockersAtPose:s.support.bodyBlockingColliders(atPose).map((x:any)=>({id:x.id,canonicalId:x.canonicalId,chunkId:x.chunkId,bounds:x.bounds}))}});if(sample.north>=300&&sample.north<=330)boundarySamples.push(sample);if(sample.north>316)break;await page.waitForTimeout(100);}}
   finally{await page.keyboard.up('w');}
   evidence.crossing=await page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.sim.pose,hit=s.support.query({domainId:s.presence.currentDomain,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24});return {pose:{...p},support:!!hit,owner:hit?.canonicalId,blocked:hit?s.support.bodyBlocked({east:p.east,north:p.north,radius:.27,standH:hit.topH,supportHeight:hit.topH}):null,chunks:s.loader.getChunkStatesAt('town',p.east,p.north,p.height+6).map((c:any)=>({id:c.chunkId,state:c.state}))};});
   evidence.crossing.samples=boundarySamples;
   await page.screenshot({path:resolve(out,'p0-boundary-crossing.png')});
   expect(evidence.crossing.pose.north).toBeGreaterThan(315);expect(evidence.crossing.support).toBe(true);expect(evidence.crossing.blocked).toBe(false);
   expect(evidence.crossing.chunks.some((c:any)=>c.id==='town-core'&&c.state==='mounted')).toBe(true);
   expect(evidence.crossing.pose.height).toBeGreaterThan(0);
   expect(evidence.crossing.samples.length).toBeGreaterThan(15);expect(evidence.crossing.samples.every((x:any)=>x.owner&&x.playerBodyBlocked===false)).toBe(true);
   const owners=new Set(evidence.crossing.samples.map((x:any)=>x.owner));expect(owners.has('legacy-town.canonical-terrain.v1:town-street')).toBe(true);expect(owners.has('legacy-town.canonical-terrain.v1:town-core')).toBe(true);
   expect(evidence.crossing.samples.slice(1).every((x:any,i:number)=>Math.abs(x.topH-evidence.crossing.samples[i].topH)<.5)).toBe(true);
  }
  const yawBefore=(await state())!.pose.yaw;
  await page.mouse.move(700,450);await page.mouse.down();
  try{await page.mouse.move(900,450,{steps:8});}finally{await page.mouse.up();}
  await expect.poll(async()=>Math.abs((await state())!.pose.yaw-yawBefore)).toBeGreaterThan(.08);
  evidence.dragLook={yawBefore,yawAfter:(await state())!.pose.yaw,pointerLocked:(await state())!.input.pointerLocked};
  expect(evidence.dragLook.pointerLocked).toBe(false);
  const observed=await state(),mountWeights=observed?.assetStages.filter((x:any)=>x.stage==='instantiate').map((x:any)=>x.bytes)??[];
  evidence.mountBudget={limitBytes:80*1024*1024,observedBytes:mountWeights,maxBytes:mountWeights.length?Math.max(...mountWeights):0};
  expect(mountWeights.length).toBeGreaterThan(0);
  expect(evidence.mountBudget.maxBytes).toBeLessThanOrEqual(evidence.mountBudget.limitBytes);
  expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 }finally{
  evidence.final=await state().catch(()=>null);evidence.errors=errors;evidence.httpErrors=httpErrors;evidence.encodings=encodings;
  await writeFile(resolve(out,'p0-cold-bandwidth.json'),JSON.stringify(evidence,null,2));
  console.log('P0_COLD_BANDWIDTH '+JSON.stringify({ready:evidence.ready?.at,backend:evidence.ready?.backend,gate:evidence.final?.gate,chunks:evidence.final?.chunks,errors,httpErrors}));
 }
});
