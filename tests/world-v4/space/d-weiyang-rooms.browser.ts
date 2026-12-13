import {Application,Color,Entity,Vec3,createGraphicsDevice,DEVICETYPE_WEBGL2,type RenderComponent} from 'playcanvas';
import {loadOriginalWeiyangRooms} from '../../../src/client/engine/world/original-weiyang-rooms';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
async function run(){
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;document.body.append(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.65,.65,.65);
 const camera=new Entity('room-review-camera');camera.addComponent('camera',{clearColor:new Color(.025,.03,.04),nearClip:.05,farClip:160,fov:75});app.root.addChild(camera);
 const light=new Entity('room-review-light');light.addComponent('light',{type:'directional',intensity:.8,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0),selection=await loadOriginalWeiyangRooms();
 containers.enableVerifiedTextureSharing([...selection.visualDependencies.values()].flat());
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set(selection.registry.chunks.map(c=>c.chunkId)),yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(selection);app.start();
 const draw=(pixels=false)=>new Promise<{draws:number;pixels?:Uint8Array;at:number}>(resolve=>{app.once('frameend',()=>{const b=pixels?new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4):undefined;if(b)gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,b);resolve({pixels:b,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame,at:performance.now()})});app.renderNextFrame=true});
 try{
  const blank=(await draw(true)).pixels!,roots=app.root.children.length,results=[];
  for(const chunk of selection.registry.chunks){
   const began=performance.now(),lease=await loader.stageWorkset([chunk.chunkId]);const mountMs=performance.now()-began;
   try{
    check(lease.ready(),'not ready '+chunk.chunkId);check(support.diagnostics.analyticSurfaces===1,'deck support ownership');
    const roots=loader.getSlot(chunk.chunkId)!.mounted!.roots,assets=selection.manifest.assets.filter(a=>a.height===selection.sourceGridSurfaces.get(chunk.chunkId)!.bounds.bottomH+.01),views=[];
    for(const asset of assets){
     const room=selection.manifest.rooms.find(r=>r.id===asset.id)!,h=room.height;let p:{east:number;north:number}|undefined;
     // Actual accepted interior foot, never a bounding-box floor substitute.
     for(let e=asset.bounds.min[0]+.5;e<asset.bounds.max[0]-.5&&!p;e+=.5)for(let n=asset.bounds.min[1]+.5;n<asset.bounds.max[1]-.5;n+=.5){const q={east:e,north:n,standH:h,radius:.28,maxStep:.03,domainId:'weiyang-hub'};if(support.queryAuthoredWalk(q)===h&&!support.bodyBlocked(q)){p={east:e,north:n};break}}
     check(p,'missing accepted foot '+asset.id);camera.setPosition(p!.east,h+1.6,-p!.north);camera.lookAt(new Vec3((asset.bounds.min[0]+asset.bounds.max[0])/2,h+1.6,-(asset.bounds.min[1]+asset.bounds.max[1])/2));
     await draw();const f=await draw(true);check(f.draws>0&&f.pixels!.some((v,i)=>v!==blank[i]),'blank '+asset.id);
     const times=[];let last=f.at;for(let i=0;i<12;i++){const frame=await draw();times.push(frame.at-last);last=frame.at}times.sort((a,b)=>a-b);
     views.push({id:asset.id,draws:f.draws,frameIntervalP95Ms:times[Math.ceil(times.length*.95)-1]});
    }
    const meshInstances=roots.flatMap(r=>r.findComponents('render') as RenderComponent[]).reduce((n,c)=>n+(c.meshInstances?.length??0),0);
    results.push({chunk:chunk.chunkId,mountMs,meshInstances,views});
   }finally{lease.release();containers.clear();await draw();check(support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===roots,'deck retirement leaked')}
  }
  return {renderer,resolution:[960,540],results,authority:'none'};
 }finally{loader.exitDomain('weiyang-hub');containers.clear();app.destroy();canvas.remove()}
}
(window as unknown as {runWeiyangRooms:typeof run}).runWeiyangRooms=run;
