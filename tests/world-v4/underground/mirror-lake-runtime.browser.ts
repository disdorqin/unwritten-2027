/** Actual old island V, corrected original S and canonical ice source.
 * Isolated review only; no gameplay permission or old lake visual replacement. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
import type {VerifiedVisualPin} from '../../../src/client/engine/assets/verified-texture-pool';
import {createTerrainGrid} from '../../../tools/voxel-tavern/town-blockout/terrain';
import {isMirrorLakeIce} from '../../../src/shared/mirror-lake';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
export async function runMirrorLake(registry:CompiledRegistry,oldRegistry:CompiledRegistry,pin:VerifiedVisualPin){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('mirror-review-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:120,fov:75});app.root.addChild(camera);
 const light=new Entity('mirror-review-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),domainId='mirror-lake',grid=createTerrainGrid();
 const releaseIce=support.registerSurface({id:'canonical-original-ice-review',domainId,bounds:{west:23,east:77,south:130,north:240,bottomH:10,topH:10},
 sample:(e,n)=>{if(!isMirrorLakeIce(e,n))return null;const h=grid.heightAt(e,n);return Math.abs(h-10)<.000001?{heightH:h,normal:[0,0,1]}:null}});
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 const show=async()=>{camera.setPosition(60,20,-195);camera.lookAt(new Vec3(50,11,-207));await capture();return capture()};
 const mount=async(r:CompiledRegistry)=>{
  const containers=new ContainerRegistry(app,0,0);containers.enableVerifiedTextureSharing([pin]);
  const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models/legacy-fixture',yieldFrame:async()=>{},worksetBudget:{visualBytes:4*1024*1024,supportBytes:1024*1024,predictedBytes:0,predictedChunks:0}});
  loader.index(r);const lease=await loader.stageWorkset(['mirror-lake-core']);check(lease.ready(),'island not mounted');
  return {loader,lease,containers,retire(){lease.release();containers.clear();check(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0,'island retirement leak')}};
 };
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,initialRoots=app.root.children.length,initialBuffers=new Set(device.buffers),initialTextures=new Set(device.textures);
  const old=await mount(oldRegistry),before=await show();
  check(before.draws>0&&before.pixels.some((v,i)=>v!==blank[i]),'old island invisible');
  const oldHeight=support.query({east:50,north:204.35,heightH:11.25,maxDrop:2,domainId})?.topH;
  const oldGhost=support.query({east:0,north:0,heightH:1.25,maxDrop:2,domainId})?.topH;
  check(oldHeight===10&&oldGhost===1.2,'old frame defect not reproduced');
  old.retire();
  const next=await mount(registry),after=await show();
  check(before.pixels.every((v,i)=>v===after.pixels[i]),'fixed collision changed original V');
  check(support.size===188,'original sidecar count mismatch');
  check(support.query({east:0,north:0,heightH:1.25,maxDrop:2,domainId})===null,'ghost support survived');
  const start={east:50,north:197.8,height:10},sim=new LocalWalkSim(start,support);sim.setDomainId(domainId);
  check(support.query({east:start.east,north:start.north,heightH:10.01,maxDrop:.02,domainId})?.topH===10,'source ice missing');
  const route=[[50,198.65],[50,200.55],[50,204.35],[50,200.55],[50,198.65],[50,197.8]],heights=[10.4,11.2,11.2,11.2,10.4,10];
  let frames=0,metres=0;const rows=[];
  for(let i=0;i<route.length;i++){
   const [e,n]=route[i];
   for(let k=0;k<2000;k++){
    const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
    const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
    const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);check(!sim.blockedCount,'island blocked '+JSON.stringify(q));
   }
   const p=sim.pose;check(Math.hypot(p.east-e,p.north-n)<.005&&Math.abs(p.height-heights[i])<1e-6&&p.grounded,'island endpoint '+JSON.stringify(p));rows.push(p);
  }
  check(support.bodyBlocked({east:56.43,north:207,standH:11.2,radius:.27,domainId}),'railing not blocked');
  check(support.bodyBlocked({east:50,north:207,standH:11.2,radius:.27,domainId}),'tiger pedestal not blocked');
  check(!support.bodyBlocked({east:50,north:204.35,standH:11.2,radius:.27,domainId}),'tiger stand blocked');
  next.retire();releaseIce();await capture();check(support.diagnostics.analyticSurfaces===0&&app.root.children.length===initialRoots,'ice lease leak');
  check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'island device objects leaked');
  return {renderer,oldHeight,oldGhost,sourceInstances:360,colliders:188,rows,frames,metres,blocked:sim.blockedCount,visualExact:true,authority:'none',after:0};
 }finally{releaseIce();app.destroy();canvas.remove()}
}
