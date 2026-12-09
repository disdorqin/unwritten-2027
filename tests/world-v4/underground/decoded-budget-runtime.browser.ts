/** Real GLB decode, actual texture/buffer object accounting and admission.
 * No GPU-driver memory or whole JS heap claim. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import type {DecodedContainerLimits,DecodedResidency} from '../../../src/client/engine/assets/decoded-residency';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const pin={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
export async function runDecodedBudget(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('decoded-budget-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 camera.setPosition(-46,-89.4,38);camera.lookAt(new Vec3(-43,-89.6,15));
 const light=new Entity('decoded-budget-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const {registry}=await loadCandidateRegistry(pin);
 const chunkId='uw.c.connected.mine-m1',target='uw.c.connected.camp-tool-house';
 const capture=()=>new Promise<Uint8Array>(resolve=>{app.once('frameend',()=>{const p=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p);resolve(p)});app.renderNextFrame=true});
 const frame=async()=>{await capture();return capture()};
 const open=(limits?:DecodedContainerLimits)=>{
  const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0,undefined,4,limits);
  const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32});
  loader.index(registry);return {support,containers,loader};
 };
 app.start();
 try{
  // Warm engine's own fullscreen and light buffers separately.
  await frame();
  const baseline=open(),source=await baseline.loader.stageWorkset([chunkId]);
  let original:Uint8Array,measured:DecodedResidency;
  try{
   original=await frame();measured=baseline.containers.decodedResidencyDiagnostics;
   check(measured.containers===23&&measured.incompleteContainers===0&&measured.vertexBufferBytes>0&&measured.textureGpuEstimatedBytes>0&&measured.retainedBufferBytes>0,'actual decoded footprint unavailable '+JSON.stringify(measured));
   check(baseline.support.size===607&&baseline.containers.residencyDiagnostics.liveInstances===175,'wrong mine V/S baseline');
  }finally{source.release();baseline.containers.clear()}
  const limits={gpuEstimatedBytes:measured!.gpuEstimatedBytes,retainedBufferBytes:measured!.retainedBufferBytes};
  const actual=open(limits),cycles=[];
  for(let i=0;i<5;i++){
   const beforeBuffers=new Set(device.buffers),beforeTextures=new Set(device.textures);
   const workset=await actual.loader.stageWorkset([chunkId]);
   let denied=false,peak;
   try{
    const ready=actual.containers.decodedResidencyDiagnostics;check(ready.gpuEstimatedBytes===limits.gpuEstimatedBytes&&ready.retainedBufferBytes===limits.retainedBufferBytes,'exact budget did not admit source');
    check((await frame()).every((v,j)=>v===original![j]),'re-entry pixels changed');
    try{const next=await actual.loader.stageWorkset([target]);next.release()}catch{denied=true}
    check(denied,'extra decoded V unexpectedly admitted at exact cap');
    peak=actual.containers.decodedResidencyDiagnostics;
    check(peak.denied>0&&peak.gpuEstimatedBytes===ready.gpuEstimatedBytes&&peak.retainedBufferBytes===ready.retainedBufferBytes&&peak.containers===23,'decoded rejection changed admitted source');
    check(actual.support.size===607&&actual.containers.residencyDiagnostics.liveInstances===175&&workset.ready(),'decoded rejection destroyed source workset');
    check((await frame()).every((v,j)=>v===original![j]),'decode budget rejection changed source pixels');
   }finally{workset.release()}
   const released=actual.containers.decodedResidencyDiagnostics;
   check(released.containers===0&&released.gpuEstimatedBytes===0&&released.retainedBufferBytes===0&&actual.support.size===0&&actual.containers.residencyDiagnostics.liveInstances===0,'decoded budget cycle leaked '+JSON.stringify(released));
   // Renderer-owned caches can exist; inspect only new registered GLB
   // geometry and texture ownership after the engine has already warmed.
   const extraBuffers=[...device.buffers].filter(b=>!beforeBuffers.has(b)).length,extraTextures=[...device.textures].filter(t=>!beforeTextures.has(t)).length;
   cycles.push({denied,peak:peak!.observedPostDecodePeakBytes,deniedTotal:peak!.denied,extraBuffers,extraTextures,after:released.gpuEstimatedBytes});
   check(extraBuffers===0&&extraTextures===0,'device object leak after decode refusal '+JSON.stringify(cycles.at(-1)));
  }
  actual.containers.clear();
  return {renderer,encodedBytes:1228300,measured:measured!,limits,cycles,after:actual.containers.decodedResidencyDiagnostics};
 }finally{app.destroy()}
}
