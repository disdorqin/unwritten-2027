import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const pin={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
async function runPixels(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});
 app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('parity-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('parity-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;check(gl,'WebGL context required');
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const {registry}=await loadCandidateRegistry(pin);
 const chunkId='uw.c.connected.mine-m1';
 // Three fixed actual mine viewpoints. Coordinate conversion E/H/-N.
 const views=[{pos:[-46,-89.4,38],target:[-43,-89.6,15]},
  {pos:[-43,-88.2,12],target:[-48,-90,35]},
  {pos:[-40,-78,28],target:[-45,-90,23]}];
 const capture=async()=>{
  return new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{
   app.once('frameend',()=>{
    const p=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p);
    resolve({pixels:p,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame});
   });app.renderNextFrame=true;
  });
 };
 app.start();
 async function variant(enabled:boolean){
  const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:enabled});
  loader.index(registry);
  const lease=await loader.stageWorkset([chunkId]);
  try{
   const stats=loader.instancingDiagnostics,frames=[];
   for(const v of views){
    camera.setPosition(...v.pos as [number,number,number]);camera.lookAt(new Vec3(...v.target));
    await capture(); // warm same camera before measurement
    frames.push(await capture());
   }
   return {frames,stats,colliders:support.size};
  }finally{lease.release();containers.clear()}
 }
 try{
  const baseline=await variant(false),optimized=await variant(true);
  check(optimized.stats.clusters>0,'no actual GPU instance batch');
  check(baseline.colliders===optimized.colliders&&support.size===0,'physics changed');
  const results=baseline.frames.map((b,i)=>{
   const a=optimized.frames[i];let changed=0,big=0,sum=0,nonBackground=0;
   for(let j=0;j<b.pixels.length;j+=4){
    const d=Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-a.pixels[j+k])));
    if(d)changed++;if(d>8)big++;sum+=d;
    if(Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-b.pixels[k])))>8)nonBackground++;
   }
   const total=b.pixels.length/4;return {baselineDraws:b.draws,optimizedDraws:a.draws,changedFraction:changed/total,largeDiffFraction:big/total,meanMaxChannelDelta:sum/total,nonBackground};
  });
  check(results.some(r=>r.optimizedDraws<r.baselineDraws&&r.nonBackground>500),'no observable draw reduction on rendered geometry');
  check(results.every(r=>r.largeDiffFraction<.005&&r.meanMaxChannelDelta<.5),'pixel parity failed '+JSON.stringify(results));
  return {renderer,backend:device.deviceType,stats:optimized.stats,results,colliders:optimized.colliders,after:support.size};
 }finally{app.destroy()}
}
Object.assign(window,{runInstancingPixels:runPixels});
