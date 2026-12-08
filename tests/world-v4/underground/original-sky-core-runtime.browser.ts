/** C independent actual PC visual + source-policy S review. Uses the exact
 * D original core asset, not a new host or registered sky entrance. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {ContainerRegistry,type LoadKey} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
import {leaseOriginalSkyCoreSupport,verifyOriginalSkyCorePolicy,originalSkyCorePolicyPin} from '../../../src/client/engine/physics/original-sky-core';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
export async function runOriginalSkyCore(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('sky-review-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:220,fov:75});app.root.addChild(camera);
 const light=new Entity('sky-review-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0),domainId='sky',chunkId='original-core-review';
 const uri='/models/world-v4/sky/original-core-r1/original-core.glb',pin={uri,sha256:originalSkyCorePolicyPin.visualSha256,bytes:8319756,kind:'V'};
 containers.enableVerifiedTextureSharing([pin]);
 const key:LoadKey={assetId:'diagnostic:original-sky-core-r1',revision:pin.sha256,uri,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin],level:0};
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,initialRoots=app.root.children.length,initialBuffers=new Set(device.buffers),initialTextures=new Set(device.textures);
  const res=await fetch('/models/world-v4/legacy/c-original-sky-core-policy-r1.json');check(res.ok,'source policy HTTP');
  const raw=await verifyOriginalSkyCorePolicy(await res.arrayBuffer()),entry=await containers.load(key);
  check(containers.acquire(key),'no exact visual lease');
  const visual=entry.instantiate('original-sky-core-review'),parent=new Entity('isolated-original-core');parent.addChild(visual);app.root.addChild(parent);
  const release=leaseOriginalSkyCoreSupport(support,raw,domainId,chunkId);
  let frames=0,metres=0;
  try{
   const renders=visual.findComponents('render') as RenderComponent[],meshInstances=renders.reduce((n,r)=>n+(r.meshInstances?.length??0),0);
   check(renders.length>=200&&meshInstances>=200&&visual.findByName('solid-door-surface'),'original visual closure incomplete');
   const h=raw.hall,steps=Array.from({length:h.stairSteps},(_,k)=>{const angle=h.stairStartAngle+(k+.5)*Math.PI*2/h.stairSteps;return [h.stairX+h.stairRadius*Math.cos(angle),(k+1)*h.stairRise,h.stairZ+h.stairRadius*Math.sin(angle)] as const});
   const bridge=[h.bridgeStartX+h.bridgeLength*Math.cos(h.bridgeAngle),h.upperY,h.bridgeStartZ+h.bridgeLength*Math.sin(h.bridgeAngle)] as const;
   const hallRoute=[[16,0,1] as const,[16,0,-2.75] as const,...steps,bridge,[18,h.upperY,-6] as const];
   const routes=[raw.dormRoute,raw.tower.route,hallRoute],reports=[];
   for(let r=0;r<routes.length;r++){
    const route=routes[r],start=route[0],sim=new LocalWalkSim({east:start[0],north:-start[2],height:750+start[1]},support);sim.setDomainId(domainId);
    const beginFrames=frames,beginMetres=metres;let reached=0;const views:number[]=[];
    const go=async(points:typeof route,show:boolean)=>{
     for(const [e,y,z] of points){const n=-z;
      for(let k=0;k<3000;k++){const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);check(sim.blockedCount===0,'sky walk blocked '+JSON.stringify(q))}
      check(Math.hypot(sim.pose.east-e,sim.pose.north-n)<.005&&Math.abs(sim.pose.height-(750+y))<.001&&sim.pose.grounded,'sky route endpoint '+JSON.stringify({target:[e,y,n],pose:sim.pose}));reached++;
     }
     if(show){const p=sim.pose;camera.setPosition(p.east,p.height+1.6,-p.north);camera.lookAt(new Vec3(p.east+.35,p.height+1.5,-p.north-1));await capture();const f=await capture();check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'sky route view blank');views.push(f.draws)}
    };
    await go(route.slice(1),true);const terminal=sim.pose;await go(route.slice(0,-1).reverse(),true);
    reports.push({route:r,metres:metres-beginMetres,frames:frames-beginFrames,reached,terminal,returned:sim.pose,views});
   }
   check(support.bodyBlocked({east:0,north:36.75,standH:763.8,radius:.27,domainId}),'closed star gate not blocked');
   check(support.query({east:0,north:0,heightH:750.2,maxDrop:.3,domainId})===null,'shaft granted support');
   check(support.query({east:-14,north:-250,heightH:796,maxDrop:.3,domainId})===null,'review departure granted landing');
   check(support.query({east:0,north:34.65,heightH:764,maxDrop:.3,domainId:'town'})===null,'wrong domain admitted');
   const defaultMaterial=(entry.asset.resource as any)?._defaultMaterial;
   release();containers.disposeInstance(entry,visual);parent.destroy();containers.release(key);containers.clear();
   await capture();
   check(support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===initialRoots,'original sky retirement leaked');
   const extra=[...device.buffers].filter(b=>!initialBuffers.has(b));check(extra.every(b=>b===defaultMaterial?._uniformBuffer)&&[...device.textures].every(t=>initialTextures.has(t)),'original sky device leak');
   return {renderer,renders:renders.length,meshInstances,reports,metres,frames,blocked:0,after:0,sharedDefaultBuffers:extra.length,authority:'none'};
  }finally{release();if(parent.parent){containers.disposeInstance(entry,visual);parent.destroy();containers.release(key);containers.clear()}}
 }finally{app.destroy();canvas.remove()}
}
