/** Actual immutable texture pooling, cross-chunk owners and device restore. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner,StreamingResources} from '../../../src/client/engine/world/streaming';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const pin={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
export async function runVerifiedTextures(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('shared-texture-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('shared-texture-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const {registry,envelope}=await loadCandidateRegistry(pin);
 const mine='uw.c.connected.mine-m1',camp='uw.c.connected.camp-tool-house';
 const mineView=()=>{camera.setPosition(-46,-89.4,38);camera.lookAt(new Vec3(-43,-89.6,15))};
 const campView=()=>{camera.setPosition(-41,-89.4,-28);camera.lookAt(new Vec3(-45,-89.5,-30))};
 const capture=()=>new Promise<Uint8Array>(resolve=>{app.once('frameend',()=>{const p=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p);resolve(p)});app.renderNextFrame=true});
 const frame=async()=>{await capture();return capture()};
 const exact=(a:Uint8Array,b:Uint8Array)=>a.every((v,i)=>v===b[i]);
 const diff=(a:Uint8Array,b:Uint8Array)=>{let count=0,max=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);if(d)count++;max=Math.max(max,d)}return {count,max}};
 let epoch=0;
 const open=(shared:boolean)=>{
  const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
  if(shared)containers.enableVerifiedTextureSharing(envelope.resources);
  const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,
   resourceIdentity:()=>({backendGeneration:'webgl2',deviceGeneration:epoch})});
  loader.index(registry);return {support,containers,loader};
 };
 app.start();
 try{
  await frame();
  const base=open(false),workset=await base.loader.stageWorkset([mine]);
  mineView();const baselinePixels=await frame(),baseline=base.containers.decodedResidencyDiagnostics;
  workset.release();base.containers.clear();
  check(baseline.textures===108,'baseline texture count changed');
  const d=open(true);
  const initialTextures=new Set(device.textures),initialBuffers=new Set(device.buffers);
  const source=await d.loader.stageWorkset([mine]);
  mineView();const sharedPixels=await frame(),shared=d.containers.decodedResidencyDiagnostics,sharedPool=d.containers.textureSharingDiagnostics!;
  check(exact(baselinePixels,sharedPixels),'shared decoded texture pixels changed '+JSON.stringify(diff(baselinePixels,sharedPixels)));
  check(shared.textures<baseline.textures&&shared.textureGpuEstimatedBytes<baseline.textureGpuEstimatedBytes&&sharedPool.hits>0,'no actual shared texture savings '+JSON.stringify({shared,sharedPool}));
  check(d.support.size===607&&d.containers.residencyDiagnostics.liveInstances===175,'mine V/S changed');
  const target=await d.loader.stageWorkset([camp]);campView();const bothPixels=await frame(),both=d.containers.decodedResidencyDiagnostics;
  const poolBeforeExit=d.containers.textureSharingDiagnostics!;
  source.release();check(target.ready()&&d.support.size===39,'independent source exit damaged target');
  campView();const targetPixels=await frame();
  // Mine is behind the camera for this fixed tool-house view.
  check(exact(bothPixels,targetPixels),'other owner texture retirement changed target pixels '+JSON.stringify(diff(bothPixels,targetPixels)));
  const targetOnly=d.containers.decodedResidencyDiagnostics,poolTarget=d.containers.textureSharingDiagnostics!;
  check(poolTarget.references>0&&poolTarget.references<poolBeforeExit.references&&poolTarget.textures>0,'shared references did not retire independently');
  target.release();
  check(d.containers.textureSharingDiagnostics!.references===0&&d.containers.decodedResidencyDiagnostics.gpuEstimatedBytes===0&&d.support.size===0,'shared pool final release leaked');
  const reopened=await d.loader.mountChunk(mine,{requireReady:true});check(reopened.state==='mounted','shared reentry failed');
  mineView();check(exact(baselinePixels,await frame()),'shared reentry pixels changed');
  const lose=gl.getExtension('WEBGL_lose_context');check(lose,'actual context loss extension unavailable');
  const event=(name:string)=>new Promise<void>((resolve,reject)=>{
   const on=()=>{clearTimeout(timer);resolve()};const timer=setTimeout(()=>{device.off(name,on);reject(Error('device event timed out: '+name))},12000);
   device.once(name,on);
  });
  const lost=event('devicelost');lose!.loseContext();await lost;check(gl.isContextLost(),'actual context was not lost');epoch++;d.loader.cancelVisualRecovery();
  const restored=event('devicerestored');await new Promise(r=>setTimeout(r,100));lose!.restoreContext();await restored;
  const reports=await d.loader.refreshMountedResources();
  check(reports.length===1&&reports[0].state==='mounted'&&!reports[0].error,'shared generation restore failed '+JSON.stringify(reports));
  mineView();const restoredPixels=await frame();check(exact(baselinePixels,restoredPixels),'shared restore pixels changed '+JSON.stringify(diff(baselinePixels,restoredPixels)));
  const recovered=d.containers.decodedResidencyDiagnostics,poolRecovered=d.containers.textureSharingDiagnostics!;
  check(recovered.textures===shared.textures&&poolRecovered.references===sharedPool.references&&d.support.size===607,'old device texture owners remained');
  d.loader.exitDomain('underground/mine');d.containers.clear();
  const after=d.containers.decodedResidencyDiagnostics,poolAfter=d.containers.textureSharingDiagnostics!;
  check(after.gpuEstimatedBytes===0&&poolAfter.references===0&&poolAfter.textures===0&&d.support.size===0,'shared final release leaked');
  // Exact pin failure before engine decode and cancelled concurrent consumers.
  const asset=registry.sharedAssets!['uw.c.native-fusion.mine-camp-link.shell.passage'];
  const lod=asset.visual.lods.find(l=>l.level===0)!;
  const key={assetId:asset.assetId,revision:asset.revision,level:0,uri:lod.uri,contentHash:lod.sha256,byteLength:lod.byteLength,backendGeneration:'webgl2',deviceGeneration:epoch};
  const bad=new ContainerRegistry(app,0,0);
  const changed=envelope.resources.map(p=>p.uri.endsWith('/T_VKI_CaveRock_BC.png')?{...p,sha256:'0'.repeat(64)}:p);
  bad.enableVerifiedTextureSharing(changed);
  let badHash=false;
  try{await bad.load(key)}catch(e){badHash=String(e).includes('integrity mismatch')}
  check(badHash&&bad.loadedCount===0&&bad.textureSharingDiagnostics!.references===0,'bad image hash did not fail closed');
  bad.clear();
  // Removing a dependency pin must not silently switch to unverified PC loading.
  const missing=new ContainerRegistry(app,0,0);
  missing.enableVerifiedTextureSharing(envelope.resources.filter(p=>!p.uri.endsWith('/T_VKI_CaveRock_BC.png')));
  let missingPin=false;
  try{await missing.load(key)}catch(e){missingPin=String(e).includes('unverified external GLB image')}
  check(missingPin&&missing.loadedCount===0&&missing.textureSharingDiagnostics!.references===0,'missing image pin fell back to network decode');
  missing.clear();
  // Textureless GLBs previously fetched verified bytes then discarded them.
  // The bytes provided to the real decoder must now be those same bytes.
  const plain=registry.sharedAssets!['uw.c.native-fusion.r4-return-station-rear-linked.shell.landing-gate'];
  const plainLod=plain.visual.lods.find(l=>l.level===0)!;
  const plainKey={assetId:plain.assetId,revision:plain.revision,level:0,uri:plainLod.uri,contentHash:plainLod.sha256,byteLength:plainLod.byteLength};
  const plainBefore=d.containers.textureSharingDiagnostics!.verifiedResources;
  const plainEntry=await d.containers.load(plainKey);
  check(d.containers.acquire(plainKey),'verified textureless GLB not loaded');
  const plainInstance=plainEntry.instantiate('verified-textureless-gate');
  d.containers.disposeInstance(plainEntry,plainInstance);d.containers.release(plainKey);
  check(d.containers.textureSharingDiagnostics!.verifiedResources===plainBefore+1,'textureless GLB verification count');
  let pinMismatch=false;
  try{await d.containers.load({...key,contentHash:'0'.repeat(64)})}catch(e){pinMismatch=String(e).includes('pin mismatch')}
  check(pinMismatch,'wrong GLB pin silently fell back');
  const cancel=new AbortController();
  const abandoned=d.containers.load(key,{signal:cancel.signal}).then(()=>false,()=>true);
  const surviving=d.containers.load(key);
  cancel.abort();check(await abandoned,'one coalesced consumer was not cancelled');
  const owned=await surviving;
  check(d.containers.acquire(key),'surviving shared decode unavailable');
  const instance=owned.instantiate('surviving-consumer');d.containers.disposeInstance(owned,instance);d.containers.release(key);
  check(d.containers.textureSharingDiagnostics!.references===0,'coalesced cancellation retained texture refs');
  const finalCancel=new AbortController();
  const pending=d.containers.load(key,{signal:finalCancel.signal}).then(()=>false,()=>true);
  finalCancel.abort();check(await pending,'final consumer not cancelled');
  d.containers.clear();
  // Verified bytes complete asynchronously. Native decode must not run
  // until the next actual host queue drain, and cancellation must remove it.
  const queue=new StreamingResources<unknown>({cacheBytes:1024,frameBudget:{ms:5,bytes:1024}});
  const queued=new ContainerRegistry(app,0,0,task=>queue.scheduleFrameTask(task));
  queued.enableVerifiedTextureSharing(envelope.resources);
  const waitFor=async()=>{const start=performance.now();while(queue.pending===0&&performance.now()-start<5000)await new Promise(r=>setTimeout(r,10));check(queue.pending===1,'verified native dispatch not queued');};
  const stagedAbort=new AbortController();
  const staged=queued.load(plainKey,{signal:stagedAbort.signal}).then(()=>false,()=>true);
  queue.drainFrame();await waitFor();
  check(queued.loadedCount===0&&queued.assetStageHistory.every(s=>s.stage!=='native-dispatch'),'verified decode bypassed queue');
  stagedAbort.abort();check(await staged&&queue.pending===0,'queued decode cancellation failed');
  queued.resetDiagnostics();
  const stagedSuccess=queued.load(plainKey);queue.drainFrame();await waitFor();
  check(queued.loadedCount===0,'native asset started while queue idle');
  queue.drainFrame();const queuedEntry=await stagedSuccess;
  check(queued.acquire(plainKey),'queued asset unavailable');
  const queuedInstance=queuedEntry.instantiate('queued-real-decode');queued.disposeInstance(queuedEntry,queuedInstance);queued.release(plainKey);
  const stages=queued.assetStageHistory;
  check(stages.map(s=>s.stage).join(',')==='verified-input,native-dispatch,instantiate','wrong measured stages '+JSON.stringify(stages));
  queued.clear();queue.clear();check(queued.loadedCount===0&&queued.textureSharingDiagnostics!.references===0,'queued decode resources leaked');
  const extraTextures=[...device.textures].filter(t=>!initialTextures.has(t)).length,extraBuffers=[...device.buffers].filter(b=>!initialBuffers.has(b)).length;
  check(extraTextures===0&&extraBuffers===0,'actual shared resources leaked '+JSON.stringify({extraTextures,extraBuffers}));
  return {renderer,baseline,shared,sharedPool,both,poolBeforeExit,targetOnly,poolTarget,recovered,poolRecovered,restoredExact:true,badHash,missingPin,verifiedTextureless:true,pinMismatch,coalescedCancellation:true,queuedVerifiedDecode:{cancelled:true,stages,after:queued.loadedCount},after,poolAfter,extraTextures,extraBuffers};
 }finally{app.destroy()}
}
