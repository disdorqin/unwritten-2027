/** Exact old forecourt and ice slide components at their authored site. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
import type {VerifiedVisualPin} from '../../../src/client/engine/assets/verified-texture-pool';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
export async function runIcePalace(registry:CompiledRegistry,pins:VerifiedVisualPin[],track:number[][]){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('palace-review-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:120,fov:75});app.root.addChild(camera);
 const light=new Entity('palace-review-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),domainId='mirror-lake',containers=new ContainerRegistry(app,0,0);containers.enableVerifiedTextureSharing(pins);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models/legacy-fixture',yieldFrame:async()=>{},worksetBudget:{visualBytes:4*1024*1024,supportBytes:1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,initialRoots=app.root.children.length,initialBuffers=new Set(device.buffers),initialTextures=new Set(device.textures);
  const lease=await loader.stageWorkset(['ice-palace']);
  try{
   check(lease.ready(),'palace not mounted');
   const counts={v:containers.residencyDiagnostics.liveInstances,s:support.size,surfaces:support.diagnostics.analyticSurfaces};
   check(counts.v===2&&counts.s===150&&counts.surfaces===8,'palace counts '+JSON.stringify(counts));
   let samples=0,maxError=0,launchOverlap=0;
   for(let i=1;i<track.length;i++){
    const a=track[i-1],b=track[i],n=Math.ceil(Math.abs(b[1]-a[1])/.025);
    for(let j=0;j<=n;j++){
     const p=a.map((v,k)=>v+(b[k]-v)*j/n);
     const hit=support.query({east:p[0],north:p[1],heightH:p[2]+.001,maxDrop:.002,domainId});
     check(hit,'missing exact source slide at '+JSON.stringify(p));const err=Math.abs(hit!.topH-p[2]);// The original launch slab overlaps the first 6cm of the slope. The exact top query legitimately chooses it for that tiny interval.
     if(err>=1e-6){check(i===1&&p[1]>=49.89&&hit!.colliderId.endsWith(':floor:0')&&err<.001,'slide profile mismatch '+JSON.stringify({p,hit,err}));launchOverlap++;}
     maxError=Math.max(maxError,err);samples++;
    }
   }
   check(support.query({east:0,north:-26,heightH:.2,maxDrop:.3,domainId})===null,'old origin ghost');
   const origin={east:460.87,north:44.15,height:12.12},sim=new LocalWalkSim(origin,support);sim.setDomainId(domainId);
   const route=[[460.87,50.22,14.28],[460.87,44.15,12.12]];
   check(lease.query({...origin,domainId}),'stair foot not supported');
   let frames=0,metres=0;
   const rows=[];
   for(const [e,n,h] of route){
    for(let k=0;k<1000;k++){
     const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
     const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
     const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
     check(!sim.blockedCount,'stair blocked '+JSON.stringify({q,target:[e,n,h]}));
    }
    check(Math.hypot(sim.pose.east-e,sim.pose.north-n)<.005&&Math.abs(sim.pose.height-h)<1e-6&&sim.pose.grounded,'stair endpoint '+JSON.stringify(sim.pose));rows.push(sim.pose);
   }
   const views=[];for(const [e,n,h] of [[484,46,12.12],[462.4,45,13.058],[460.87,50.22,14.28]]){camera.setPosition(e+5,h+7,-n+8);camera.lookAt(new Vec3(e,h,-n));await capture();const f=await capture();check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'view missing');views.push(f.draws)}
   check(support.query({east:462.4,north:45,heightH:13.06,maxDrop:.1,domainId:'wrong'})===null,'wrong domain');
   lease.release();containers.clear();await capture();check(support.size===0&&support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0&&app.root.children.length===initialRoots,'retirement leaked');
   check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'device leak');
   return {renderer,counts,samples,maxError,launchOverlap,frames,metres,rows,blocked:sim.blockedCount,views,authority:'none',after:0};
  }finally{lease.release();containers.clear()}
 }finally{app.destroy();canvas.remove()}
}
