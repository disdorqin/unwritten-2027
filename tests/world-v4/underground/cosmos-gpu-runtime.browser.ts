/** Real GPU backend, exact C17 worker and public runtime. No new terrain algorithm. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,PROJECTION_ORTHOGRAPHIC,StandardMaterial,Vec3} from 'playcanvas';
import {CosmosTerrainRuntime,type CosmosPrepared} from '../../../src/client/engine/world/cosmos-runtime';
import {direction,sharedNativeEdge,type Vec,type Region,type NativeResource} from '../../../src/client/engine/world/cosmos-selection.generated.js';
import {StreamingResources} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Vec,b:Vec)=>a.reduce((n,x,i)=>n+x*b[i],0);
const unit=(a:Vec)=>a.map(x=>x/Math.hypot(...a)) as Vec;
const dir=(r:Region,u:number,v:number)=>{const d=direction(r,u,v);return unit([d.x,d.y,d.z])};
const kids=(r:Region)=>[0,1].flatMap(i=>[0,1].map(j=>({face:r.face,level:r.level+1,i:r.i*2+i,j:r.j*2+j})));
const denied=async(f:()=>Promise<unknown>)=>{let ok=false;try{await f()}catch{ok=true}check(ok,'expected refusal')};
export async function runCosmosGpu(){
 const canvas=document.createElement('canvas');canvas.width=384;canvas.height=288;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.clusteredLightingEnabled=false;
 const support=new SupportIndex(),streaming=new StreamingResources<unknown>({cacheBytes:32*1024*1024,frameBudget:{ms:8,bytes:1024*1024}});
 const timer=setInterval(()=>streaming.drainFrame(),4);
 const parent:Region={face:4,level:11,i:2047,j:1023},eastRegion:Region={face:0,level:11,i:0,j:1023},northRegion:Region={face:4,level:11,i:2047,j:1024};
 const up=dir(parent,1,1),east=unit(cross([0,1,0],up)),north=cross(up,east),origin=up.map(x=>x*500000) as Vec;
 const domainId='lab-new-gpu-cosmos-terrain',frame={origin,east,north,up};
 const mat=new StandardMaterial();mat.useLighting=false;mat.diffuse.set(.7,.5,.3);mat.emissive.set(.8,.6,.4);mat.update();
 const camera=new Entity('terrain-coverage-camera');camera.addComponent('camera',{projection:PROJECTION_ORTHOGRAPHIC,orthoHeight:180,clearColor:new Color(.01,.02,.03),nearClip:1,farClip:6000});
 camera.setPosition(0,2500,0);camera.setEulerAngles(-90,0,0);app.root.addChild(camera);
 // Use no persistent cache to exercise actual Worker generation every time.
 const runtime=new CosmosTerrainRuntime({app,support,streaming,domainId,planetId:'red-gravel',frame,material:mat,derivedCache:{get:async()=>undefined,put:async()=>true}});
 const base=app.root.children.length;
 const terrainBuffers=()=>{
  const meshes=app.root.children.filter(c=>c.name.startsWith('cosmos:')).flatMap(c=>(c as Entity).render!.meshInstances.map(m=>m.mesh));
  return new Set(meshes.flatMap(m=>m?[m.vertexBuffer,...m.indexBuffer].filter(b=>!!b):[]));
 };
 const observed=new Set<ReturnType<typeof terrainBuffers> extends Set<infer T>?T:never>();
 const recordBuffers=()=>{
  const active=terrainBuffers();for(const b of active){check(device.buffers.has(b),'terrain buffer not registered');observed.add(b)}
  for(const b of observed)if(!active.has(b))check(!device.buffers.has(b),'retired terrain buffer retained');
  return active.size;
 };
 const snap=()=>({active:runtime.active,support:support.diagnostics.analyticSurfaces,entities:app.root.children.length-base,bytes:runtime.bytes,revision:runtime.revision,buffers:device.buffers.size});
 const capture=()=>new Promise<{mask:Uint8Array;draws:number;coverage:number}>(resolve=>{
  app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   const mask=new Uint8Array(pixels.length/4);let coverage=0;for(let i=0;i<mask.length;i++)if(pixels[4*i]>80){mask[i]=1;coverage++}
   resolve({mask,coverage,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true;
 });
 const rendered=async()=>{await capture();return capture()};
 const diff=(a:Uint8Array,b:Uint8Array)=>a.reduce((n,v,i)=>n+Number(v!==b[i]),0);
 let maxSDeltaM=0,samples=0;
 const verify=(regions:Region[])=>{
  for(const r of regions)for(const u of [.05,.5,.95])for(const v of [.05,.5,.95]){
   const hit=runtime.query(dir(r,u,v));check(hit?.kind==='native','missing canonical surface '+JSON.stringify(r));
   const delta=hit!.bodyFixed.map((x,i)=>x-origin[i]) as Vec;
   const [e,n,h]=[dot(delta,east),dot(delta,north),dot(delta,up)];
   const s=support.query({domainId,east:e,north:n,heightH:h+.05,maxDrop:.1});
   check(s&&Math.abs(s.topH-h)<.002,'GPU source S height mismatch');
   maxSDeltaM=Math.max(maxSDeltaM,Math.abs(s!.topH-h));samples++;
  }
 };
 app.start();
 try{
  await runtime.initialize();
  const p=await runtime.prepare(parent,1),e=await runtime.prepare(eastRegion,1),n=await runtime.prepare(northRegion,1);
  await runtime.install([p,e,n]);verify([parent,eastRegion,northRegion]);
  const aabbs=app.root.children.filter(c=>c.name.startsWith('cosmos:')).flatMap(c=>(c as Entity).render!.meshInstances.map(m=>m.aabb));
  const maxY=Math.max(...aabbs.map(b=>b.getMax().y)),minY=Math.min(...aabbs.map(b=>b.getMin().y));
  camera.setPosition(0,maxY+1000,0);camera.camera!.farClip=maxY-minY+2000;
  check(Number.isFinite(maxY)&&Number.isFinite(minY),'terrain bounds not finite');
  const coarse=snap(),coarseFrame=await rendered();recordBuffers();check(coarse.active===3&&coarse.support===3&&coarseFrame.coverage>1000,'coarse GPU coverage absent '+JSON.stringify({coarse,draws:coarseFrame.draws,coverage:coarseFrame.coverage,center:runtime.query(up),positions:app.root.children.filter(c=>c.name.startsWith('cosmos:')).map(c=>({name:c.name,pos:c.getPosition().toString()}))}));
  const raw:CosmosPrepared[]=[];for(const r of kids(parent))raw.push(await runtime.prepare(r,2));
  await denied(()=>runtime.split(parent,raw));check(runtime.revision===coarse.revision&&runtime.active===3,'invalid seam replaced parent');
  for(const h of raw)runtime.discard(h);
  const children:CosmosPrepared[]=[];for(const r of kids(parent))children.push(await runtime.prepare(r,2,[e,n]));
  await runtime.split(parent,children);verify([...kids(parent),eastRegion,northRegion]);
  const refined=snap(),fineFrame=await rendered();recordBuffers();check(refined.active===6&&refined.support===6&&fineFrame.coverage>1000,'refined GPU coverage absent');
  const rawEast:CosmosPrepared[]=[];for(const r of kids(eastRegion))rawEast.push(await runtime.prepare(r,3));
  await denied(()=>runtime.split(eastRegion,rawEast));check(runtime.revision===refined.revision,'stale coarse dependency mutated world');
  const restitched:CosmosPrepared[]=[];
  for(const h of children)if(sharedNativeEdge(h.resource.patch,e.resource.patch))restitched.push(await runtime.prepare(h.resource.patch.region,3,[n]));
  await runtime.split(eastRegion,rawEast,restitched);verify([...kids(parent),...kids(eastRegion),northRegion]);
  const eastFine=snap(),eastFrame=await rendered();recordBuffers();check(eastFine.active===9&&eastFine.support===9,'second GPU split count');
  const back=await runtime.prepare(eastRegion,4),restore:CosmosPrepared[]=[];
  for(const h of restitched)restore.push(await runtime.prepare(h.resource.patch.region,4,[back,n]));
  await denied(()=>runtime.restore(back,restore,1));check(runtime.revision===eastFine.revision,'occupied rollback mutated world');
  await runtime.restore(back,restore,0);verify([...kids(parent),eastRegion,northRegion]);
  const restored=snap(),restoredFrame=await rendered();recordBuffers();check(restored.active===6&&restored.support===6,'restored coverage count');
  const changes={coarseFine:diff(coarseFrame.mask,fineFrame.mask),fineEast:diff(fineFrame.mask,eastFrame.mask),restored:diff(fineFrame.mask,restoredFrame.mask)};
  check(changes.coarseFine<200&&changes.fineEast<200&&changes.restored===0,'terrain GPU coverage parity '+JSON.stringify(changes));
  const owned=[...observed];check(owned.length>0,'no actual terrain GPU buffers');
  await runtime.dispose(0);const released=snap();
  check(released.active===0&&released.support===0&&released.entities===0&&released.bytes===0,'terrain runtime retained V/S');
  check(owned.every(b=>!device.buffers.has(b)),'terrain GPU buffers survived disposal');
  // Retire a genuinely allocated off-scene mesh while the frame queue is
  // stopped. Disposing must cancel the queued index work without another tick.
  const paused=new StreamingResources<unknown>({cacheBytes:1024*1024,frameBudget:{ms:8,bytes:1024*1024}});
  const late=new CosmosTerrainRuntime({app,support,streaming:paused,domainId:domainId+'-paused',planetId:'red-gravel',frame,material:mat,derivedCache:{get:async()=>undefined,put:async()=>true}});
  const waitQueue=async()=>{
   const deadline=performance.now()+10000;
   while(!paused.pending&&performance.now()<deadline)await new Promise(r=>setTimeout(r,4));
   check(paused.pending>0,'expected queued terrain work');
  };
  const beforeLate=new Set(device.buffers);
  let cancelled=false,allocated=0;
  try{
   await late.initialize();
   const pending=late.prepare(parent,1).then(()=>false,()=>true);
   await waitQueue();
   paused.drainFrame(); // actual V allocation, no subsequent S builder ticks
   await waitQueue();
   allocated=[...device.buffers].filter(b=>!beforeLate.has(b)).length;
   check(allocated>=2,'off-scene terrain mesh not allocated');
   await Promise.all([late.dispose(0),late.dispose(0)]);
   cancelled=await pending;
   check(cancelled&&paused.pending===0&&late.bytes===0&&late.active===0&&support.diagnostics.analyticSurfaces===0,'paused preparation did not cancel');
   check([...device.buffers].every(b=>beforeLate.has(b)),'off-scene GPU allocation leaked');
  }finally{await late.dispose(0);paused.clear()}
  const pendingCommit=new CosmosTerrainRuntime({app,support,streaming:paused,domainId:domainId+'-pending-commit',planetId:'red-gravel',frame,material:mat,derivedCache:{get:async()=>undefined,put:async()=>true}});
  let commitCancelled=false;
  try{
   await pendingCommit.initialize();
   const pump=setInterval(()=>paused.drainFrame(),4);
   let handle:CosmosPrepared;
   try{handle=await pendingCommit.prepare(parent,1)}finally{clearInterval(pump)}
   const operation=pendingCommit.install([handle]).then(()=>false,()=>true);
   await waitQueue();
   await pendingCommit.dispose(0);commitCancelled=await operation;
   check(commitCancelled&&paused.pending===0&&pendingCommit.bytes===0&&pendingCommit.active===0&&support.diagnostics.analyticSurfaces===0,'queued commit escaped lifecycle cancellation');
   check([...device.buffers].every(b=>beforeLate.has(b)),'queued commit GPU resources leaked');
  }finally{await pendingCommit.dispose(0);paused.clear()}
  let startedCache!:()=>void;
  const cacheStarted=new Promise<void>(r=>startedCache=r);
  const blockedCache=new CosmosTerrainRuntime({app,support,streaming:paused,domainId:domainId+'-blocked-cache',planetId:'red-gravel',frame,material:mat,derivedCache:{get:()=>{startedCache();return new Promise(()=>{})},put:async()=>true}});
  let cacheCancelled=false;
  try{
   await blockedCache.initialize();
   const operation=blockedCache.prepare(parent,1).then(()=>false,()=>true);
   await cacheStarted;
   await blockedCache.dispose(0);cacheCancelled=await operation;
   check(cacheCancelled&&paused.pending===0&&blockedCache.bytes===0&&blockedCache.active===0,'blocked cache delayed retirement');
  }finally{await blockedCache.dispose(0);paused.clear()}
  return {renderer,backend:device.deviceType,coarse,refined,eastFine,restored,released,pausedCancellation:{cancelled,allocated,commitCancelled,cacheCancelled,queue:paused.pending},coverage:[coarseFrame.coverage,fineFrame.coverage,eastFrame.coverage,restoredFrame.coverage],draws:[coarseFrame.draws,fineFrame.draws,eastFrame.draws,restoredFrame.draws],changes,samples,maxSDeltaM,gpuBuffersReleased:owned.length,cache:runtime.cacheDiagnostics,budget:streaming.frameBudgetSummary};
 }finally{await runtime.dispose(0);clearInterval(timer);streaming.clear();mat.destroy();app.destroy()}
}
