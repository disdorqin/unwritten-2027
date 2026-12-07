/** Actual joint draw policy on the same frozen mine-camp selection. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidateHlod,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry,configureDecoders} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const pin={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
export async function runHybridVisuals(route:number[][]){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('hybrid-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:200,fov:75});app.root.addChild(camera);
 const light=new Entity('hybrid-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const {registry,envelope}=await loadCandidateRegistry(pin);
 const visualDependencies=await loadCandidateVisualDependencies({uri:'/models/world-v4/underground/runtime/c-p01-closed.visual-dependencies.json',sha256:'0de8582bac6916e5f8d48017c63cf03fcd44fc352289d75c7097ca658e334cc8'},envelope);
 containers.enableVerifiedTextureSharing(envelope.resources);
 const manifest=await loadCandidateHlod({uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-meshopt.json',sha256:'e6744106bf55f76ae31c7280eeadc161fa351fa52d8e921e7c26a7a6694c99d4'},envelope);
 await configureDecoders({meshopt:{bundled:true}});
 const allMembers=manifest.groups.flatMap(g=>g.members.map(m=>m.instanceId));
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{
  app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true;
 });
 const views=[0,2,4,6,8,10].map(i=>{const a=route[i],b=route[i+1];return {pos:new Vec3(a[0],a[2]+1.6,-a[1]),target:new Vec3(b[0],b[2]+1.6,-b[1])}});
 const at=async(v:typeof views[number])=>{camera.setPosition(v.pos);camera.lookAt(v.target);await capture();return capture()};
 const warm=async(parent:Entity,signal:AbortSignal)=>{parent.enabled=true;await capture();parent.enabled=false;signal.throwIfAborted();return true};
 app.start();
 async function variant(mode:'raw'|'instancing-first'|'hlod-first'){
  const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:mode!=='raw',
   preferStaticReplacementMembers:mode==='hlod-first'?allMembers:undefined,visualDependencies,
   worksetBudget:{visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0}});
  loader.index(registry);const workset=await loader.stageWorkset(envelope.chunkIds);
  try{
   const sourceS=support.size,sourceV=containers.residencyDiagnostics.liveInstances,baseBytes=loader.worksetBudgetDiagnostics!.visualBytes;
   const instanceMembers=new Set(envelope.chunkIds.flatMap(id=>[...loader.getInstancingMembers(id)])),stats=loader.instancingDiagnostics;
   check(instanceMembers.size===stats.instances,'actual cluster membership mismatch');
   const frames:Awaited<ReturnType<typeof capture>>[]=[];for(const v of views)frames.push(await at(v));
   const leases=[],rejected:string[]=[],selected:string[]=[],disjointSameChunk:string[]=[];
   if(mode!=='raw')for(const group of manifest.groups){
    const overlap=group.members.some(m=>instanceMembers.has(m.instanceId));
    if(overlap){
     let failed=false;try{const l=await loader.prepareHlodGroup(group,warm);l.release()}catch(e){failed=String(e).includes('member overlap')}
     check(failed,'overlap not rejected precisely '+group.id);rejected.push(group.id);
    }else{
     leases.push(await loader.prepareHlodGroup(group,warm));selected.push(group.id);
     if(loader.getInstancingMembers(group.chunkId).length)disjointSameChunk.push(group.id);
    }
   }
   if(mode==='hlod-first')check(selected.length===12&&!rejected.length,'preferred HLOD plan incomplete');
   if(mode==='instancing-first')check(rejected.length>0&&disjointSameChunk.length>0,'fixture lacks actual coexistence and overlap');
   const view={distance:30,fovY:75*Math.PI/180,viewportHeight:180};
   check(leases.every(l=>l.update(view)==='parent'),'joint parent selection incomplete');
   const hybrid:Awaited<ReturnType<typeof capture>>[]=[];for(const v of views)hybrid.push(await at(v));
   const additionalBytes=loader.worksetBudgetDiagnostics!.visualBytes-baseBytes;
   check(additionalBytes===manifest.groups.filter(g=>selected.includes(g.id)).reduce((n,g)=>n+g.bytes,0),'hybrid resource accounting mismatch');
   check(sourceS===1027&&sourceV===322&&support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV+leases.length,'hybrid source V/S lost');
   for(const l of leases)l.release();
   check(loader.instancingDiagnostics.bufferBytes===stats.bufferBytes&&support.size===sourceS,'HLOD release affected instancing/S');
   const restored=await at(views[0]);check(restored.pixels.every((v,i)=>v===frames[0].pixels[i]),'hybrid fallback not exact');
   return {frames,hybrid,stats,selected,rejected,disjointSameChunk,additionalBytes,restoredExact:true};
  }finally{workset.release();containers.clear();check(support.size===0&&loader.instancingDiagnostics.bufferBytes===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0,'joint visual exit leaked')}
 }
 try{
  const raw=await variant('raw'),i=await variant('instancing-first'),h=await variant('hlod-first');
  const compare=(before:typeof raw.frames,after:typeof raw.frames)=>before.map((b,i)=>{
   const a=after[i];let big=0,sum=0;for(let j=0;j<b.pixels.length;j+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[j+k]-a.pixels[j+k])));if(d>8)big++;sum+=d}
   return {before:b.draws,after:a.draws,largeDiffFraction:big/(b.pixels.length/4),meanMaxChannelDelta:sum/(b.pixels.length/4)};
  });
  const report=(v:typeof i)=>{
   const before=compare(raw.frames,v.frames),after=compare(raw.frames,v.hybrid);
   check(before.every(r=>r.largeDiffFraction<.005&&r.meanMaxChannelDelta<.5)&&after.every(r=>r.largeDiffFraction<.005&&r.meanMaxChannelDelta<.5),'joint visual parity failure '+JSON.stringify({before,after}));
   check(after.reduce((n,r)=>n+r.before,0)>after.reduce((n,r)=>n+r.after,0),'joint optimization has no overall draw benefit');
   return {stats:v.stats,selected:v.selected,rejected:v.rejected,disjointSameChunk:v.disjointSameChunk,additionalBytes:v.additionalBytes,restoredExact:v.restoredExact,before,after};
  };
  return {renderer,instancingFirst:report(i),hlodFirst:report(h),after:support.size};
 }finally{app.destroy()}
}
