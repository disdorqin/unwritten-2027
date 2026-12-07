/** All 286 original authored candidate routes against actual mounted V/S.
 * Independent domain worksets; test-authorized door endpoints are not
 * production authority. No teleport within a route or fabricated support. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidateVisualDependencies,loadCandidatePartition,loadCandidateDynamicBlockers} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND,STEP_HEIGHT} from '../../../src/client/engine/player/walk-sim';
import type {DynamicBlockerSpec} from '../../../src/client/engine/world/dynamic-blocker';
type Route={chunkId:string;domainId:string;id:string;points:number[][]};
type Door=DynamicBlockerSpec&{portalPoint:number[];outside:number[];inside:number[]};
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const foot=(p:number[])=>({east:p[0],north:p[1],height:p[2]});
const root='/models/world-v4/underground/runtime/';
export async function runFullRoutes(domainId:string,routes:Route[]){
 const {registry,envelope}=await loadCandidateRegistry({envelopeUri:root+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'});
 const deps=await loadCandidateVisualDependencies({uri:root+'c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},envelope);
 const partition=await loadCandidatePartition({uri:root+'c-full-closed-r2.partition-v3.json',sha256:'640e959017865171048ca155bfcb2212548cdb30f171c886e36c448472953e35'},envelope);
 const doors=(await loadCandidateDynamicBlockers({uri:root+'c-full-closed-r2.door-states.json',sha256:'0c6ea29d0f9ea0a2c0c4bf19fc338d18ce284d92aa0a00b6fe048db7f1dc0ce9'},envelope) as Door[]).filter(d=>d.domainId===domainId);
 const ids=registry.chunks.filter(c=>c.domainId===domainId).map(c=>c.chunkId);
 check(ids.length>0&&new Set(routes.map(r=>r.chunkId)).size===ids.length&&routes.every(r=>ids.includes(r.chunkId)&&r.domainId===domainId),'route source coverage mismatch');
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('authored-route-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:150,fov:75});app.root.addChild(camera);
 const light=new Entity('authored-route-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);containers.enableVerifiedTextureSharing(envelope.resources);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',visualDependencies:deps,yieldFrame:async()=>{},maxInstancesPerFrame:32,
  worksetBudget:{visualBytes:64*1024*1024,supportBytes:16*1024*1024,predictedBytes:0,predictedChunks:0},enableStaticInstancing:true});
 loader.index(registry);loader.indexPartition(partition);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,initialTextures=new Set(device.textures),initialBuffers=new Set(device.buffers),initialRoots=app.root.children.length;
  const lease=await loader.stageWorkset(ids);
  try{
   check(lease.ready(),'domain not ready');
   const sourceS=support.size,sourceV=containers.residencyDiagnostics.liveInstances,encoded=loader.worksetBudgetDiagnostics!.visualBytes;
   const counts={chunks:ids.length,instances:sourceV,colliders:sourceS,encoded};
   const rows=[],doorRows=[],visible=[];
   const walk=(points:number[][])=>{
    const sim=new LocalWalkSim(foot(points[0]),support);sim.setDomainId(domainId);
    let frames=0,metres=0,maxHeightError=0,nonflat=0;
    if(!lease.query({...foot(points[0]),domainId}))return {pass:false,frames,metres,maxHeightError,nonflat,blocked:0,segment:0,reason:'start unsupported',final:sim.pose};
    for(let i=1;i<points.length;i++){
     const t=foot(points[i]),limit=Math.ceil(Math.hypot(t.east-sim.pose.east,t.north-sim.pose.north)/(WALK_METRES_PER_SECOND/60))+75;
     let stuck=0;
     if(Math.abs(points[i][2]-points[i-1][2])>1e-5)nonflat++;
     for(let k=0;k<limit;k++){
      const p=sim.pose,dx=t.east-p.east,dy=t.north-p.north,d=Math.hypot(dx,dy);
      if(d<.006)break;
      const m=Math.min(1,d/(WALK_METRES_PER_SECOND/60));
      sim.update(1/60,{right:dx/d*m,forward:dy/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      const q=sim.pose,step=Math.hypot(q.east-p.east,q.north-p.north);metres+=step;frames++;stuck=step<1e-8?stuck+1:0;
      if(stuck>=12)break;
     }
     const q=sim.pose,err=Math.abs(q.height-t.height);maxHeightError=Math.max(maxHeightError,err);
     if(Math.hypot(q.east-t.east,q.north-t.north)>.006||err>(i===points.length-1?.05:STEP_HEIGHT+.001)||!q.grounded)return {pass:false,frames,metres,maxHeightError,nonflat,blocked:sim.blockedCount,segment:i,reason:'walk endpoint failed',final:q,target:points[i]};
    }
    return {pass:sim.blockedCount===0,frames,metres,maxHeightError,nonflat,blocked:sim.blockedCount,final:sim.pose};
   };
   for(const id of ids){
    const door=doors.find(d=>d.chunkId===id),rr=routes.filter(r=>r.chunkId===id);
    let binding:Awaited<ReturnType<DomainLoader['prepareDynamicBlocker']>>|undefined;
    if(door){
     binding=await loader.prepareDynamicBlocker(door);
     check(binding.setStateFromAuthority('closed',1),'door close failed '+id);
     const closedIn=walk([door.outside,door.inside]),closedOut=walk([door.inside,door.outside]);
     check(!closedIn.pass&&!closedOut.pass,'closed door route passed '+id);
     check(binding.setStateFromAuthority('open',2),'door open failed '+id);
     const openIn=walk([door.outside,door.inside]),openOut=walk([door.inside,door.outside]);
     check(openIn.pass&&openOut.pass,'open door route failed '+id);
     doorRows.push({id,closedIn:!closedIn.pass,closedOut:!closedOut.pass,openIn:openIn.pass,openOut:openOut.pass});
    }
    for(const r of rr)rows.push({chunkId:id,id:r.id,...walk(r.points)});
    const p=rr[0].points[0],t=rr[0].points[1]??p;
    camera.setPosition(p[0],p[2]+1.6,-p[1]);camera.lookAt(new Vec3(t[0],t[2]+1.55,-t[1]));
    await capture();const f=await capture();visible.push({id,draws:f.draws,changed:f.pixels.some((v,i)=>v!==blank[i])});
    if(binding)check(binding.setStateFromAuthority(domainId==='underground/mine'?'open':'closed',3),'source restore failed '+id);
   }
   check(sourceS===support.size&&sourceV===containers.residencyDiagnostics.liveInstances&&encoded===loader.worksetBudgetDiagnostics!.visualBytes,'route state changed residency');
   const report={renderer,domainId,counts,rows,doorRows,visible,summary:{routes:rows.length,passed:rows.filter(r=>r.pass).length,frames:rows.reduce((n,r)=>n+r.frames,0),metres:rows.reduce((n,r)=>n+r.metres,0),nonflat:rows.reduce((n,r)=>n+r.nonflat,0),blocked:rows.reduce((n,r)=>n+r.blocked,0),visible:visible.filter(r=>r.draws>0&&r.changed).length}};
   lease.release();containers.clear();
   check(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&containers.textureSharingDiagnostics!.references===0&&loader.worksetBudgetDiagnostics!.reservations===0&&loader.instancingDiagnostics.bufferBytes===0&&app.root.children.length===initialRoots,'domain exit leak');
   check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'device exit leak');
   return {...report,after:0};
  }finally{lease.release();containers.clear()}
 }finally{app.destroy();canvas.remove()}
}
