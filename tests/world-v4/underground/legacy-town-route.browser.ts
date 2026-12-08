/** Original town V/S in the public PlayCanvas runtime. No replacement geometry,
 * no new production host or authority. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
import type {VerifiedVisualPin} from '../../../src/client/engine/assets/verified-texture-pool';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
export async function runLegacyTownRoute(registry:CompiledRegistry,pins:VerifiedVisualPin[],q2=false){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('legacy-route-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:140,fov:75});app.root.addChild(camera);
 const light=new Entity('legacy-route-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);containers.enableVerifiedTextureSharing(pins);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models/legacy-fixture',enablePinnedQ2Clusters:q2,yieldFrame:async()=>{},maxInstancesPerFrame:16,
 worksetBudget:{visualBytes:64*1024*1024,supportBytes:32*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,initialTextures=new Set(device.textures),initialBuffers=new Set(device.buffers),initialRoots=app.root.children.length;
  const lease=await loader.stageWorkset(registry.chunks.map(c=>c.chunkId));
  try{
   check(lease.ready(),'legacy town not ready');
   const defaults=app.assets.list().filter(a=>a.type==='container').map(a=>(a.resource as any)?._defaultMaterial).filter(Boolean);
   const clusters=loader.pinnedQ2Diagnostics;
   check(q2?clusters.some(x=>x.staticBatchGroups>0):clusters.length===0,'pinned Q2 binding '+JSON.stringify(clusters));
   const counts={v:containers.residencyDiagnostics.liveInstances,s:support.size,encoded:loader.worksetBudgetDiagnostics!.visualBytes,verified:containers.textureSharingDiagnostics!.verifiedResources};
   check(counts.v===18&&counts.s===36341&&counts.verified===18,'legacy V/S counts '+JSON.stringify(counts));
   const origin={east:159,north:220.9,height:16},sim=new LocalWalkSim(origin,support);sim.setDomainId('town');
   check(lease.query({...origin,domainId:'town'}),'start not supported');
   const path=[[159,225.6],[159,226.65],[165.65,226.65],[165.65,235.3],[165.65,226.65],[159,226.65],[159,225.6],[159,220.9]],heights=[16.9,16.9,16.9,21.4,16.9,16.9,16.9,16];
   let frames=0,metres=0;const rows=[];
   for(let i=0;i<path.length;i++){
    const [e,n]=path[i];
    for(let k=0;k<2000;k++){
     const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
     const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
     const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
     check(sim.blockedCount===0,'tavern blocked '+JSON.stringify(q));
    }
    const p=sim.pose;check(Math.hypot(p.east-e,p.north-n)<.005&&Math.abs(p.height-heights[i])<1e-6&&p.grounded,'tavern endpoint '+JSON.stringify(p));
    const direction=i<4?1:-1;
    camera.setPosition(p.east,p.height+1.6,-p.north);camera.lookAt(new Vec3(p.east,p.height+1.5,-p.north-2*direction));
    await capture();const f=await capture();
    check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'route view absent');
    const pixels=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(f.pixels)))).map(x=>x.toString(16).padStart(2,'0')).join('');
    rows.push({pose:p,draws:f.draws,pixels});
   }
   // Source wall, known upper floor, and scoped exit negative controls.
   check(support.bodyBlocked({east:160.8,north:225.5,standH:16.9,radius:.27,domainId:'town'}),'south wall not blocked');
   check(!lease.query({...origin,domainId:'wrong'}),'wrong domain admitted');
   lease.release();containers.clear();
   check(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0&&app.root.children.length===initialRoots,'town retirement leaked');
   await capture(); const extraBuffers=[...device.buffers].filter(b=>!initialBuffers.has(b)),extraTextures=[...device.textures].filter(t=>!initialTextures.has(t));
   const sharedDefault=extraBuffers.filter(b=>defaults.some(m=>m._uniformBuffer===b)||((app.scene as any).defaultMaterial?._uniformBuffer===b));
   check(sharedDefault.length===extraBuffers.length&&extraTextures.length===0,'non-default resource retained');
   const stable=new Set(device.buffers),second=await loader.stageWorkset(registry.chunks.map(c=>c.chunkId));
   try{check(second.ready(),'reentry unavailable');camera.setPosition(159,17.6,-220.9);camera.lookAt(new Vec3(159,17.5,-225));await capture();await capture();}finally{second.release();containers.clear()}
   await capture();check([...device.buffers].every(b=>stable.has(b))&&device.buffers.size===stable.size&&[...device.textures].every(t=>initialTextures.has(t)),'reentry increased device cache');
   check(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0,'reentry leaked V/S');
   check(loader.pinnedQ2Diagnostics.length===0,'Q2 cluster lease leaked');
   return {renderer,counts,clusters,rows,metres,frames,blocked:sim.blockedCount,after:0,sharedDefaultBuffers:sharedDefault.length,sharedDefaultBytes:sharedDefault.reduce((n,b)=>n+((b as any).format?.byteSize??0),0),authority:'none'};


  }finally{lease.release();containers.clear()}
 }finally{app.destroy();canvas.remove()}
}
