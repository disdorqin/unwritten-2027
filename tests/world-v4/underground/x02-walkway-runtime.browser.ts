/** Independent C review of the exact D-authored isolated ridge deck. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
type P=[number,number,number];
type Pin={uri:string;sha256:string;bytes:number;kind:string};
export async function runX02Walkway(registry:CompiledRegistry,pin:Pin){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('x02-review-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:300,fov:70});app.root.addChild(camera);
 const light=new Entity('x02-review-light');light.addComponent('light',{type:'directional',intensity:1,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 containers.enableVerifiedTextureSharing([pin]);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',visualDependencies:new Map([[pin.uri,[pin]]]),yieldFrame:async()=>{},worksetBudget:{visualBytes:1024*1024,supportBytes:1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,initialBuffers=new Set(device.buffers),initialTextures=new Set(device.textures),roots=app.root.children.length;
  const id=registry.chunks[0].chunkId,domainId=registry.chunks[0].domainId;
  const lease=await loader.stageWorkset([id]);
  try{
   check(lease.ready(),'ridge lease unavailable');
   const s=support.diagnostics,verified=containers.textureSharingDiagnostics!.verifiedResources;
   check(verified===1,'glTF bytes not verified');
   const triangles:P[][]=[];
   const tmp=new Vec3();
   for(const comp of app.root.findComponents('render') as RenderComponent[])for(const mi of comp.meshInstances??[]){
    const p:number[]=[],indices:number[]=[];if(!mi.mesh)throw Error('missing ridge mesh');mi.mesh.getPositions(p);mi.mesh.getIndices(indices);
    const verts:P[]=[];
    for(let i=0;i<p.length;i+=3){mi.node.getWorldTransform().transformPoint(tmp.set(p[i],p[i+1],p[i+2]),tmp);verts.push([tmp.x,-tmp.z,tmp.y])}
    for(let i=0;i<indices.length;i+=3)triangles.push([verts[indices[i]],verts[indices[i+1]],verts[indices[i+2]]]);
   }
   check(triangles.length===1596,'visual triangle count '+triangles.length);
   const visualHeights=(e:number,n:number)=>{
    const hs:number[]=[];
    for(const [a,b,c] of triangles){
     const det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(det)<1e-7)continue;
     const u=((b[1]-c[1])*(e-c[0])+(c[0]-b[0])*(n-c[1]))/det,v=((c[1]-a[1])*(e-c[0])+(a[0]-c[0])*(n-c[1]))/det,w=1-u-v;
     if(Math.min(u,v,w)>=-1e-6)hs.push(u*a[2]+v*b[2]+w*c[2]);
    }return hs;
   };
   const waypoints:P[]=[[385,321.4,31.16],[385,255.99033415211633,43.8],[505.4,255.99033415211633,18.6]];
   const at=(e:number,n:number,h:number)=>support.query({east:e,north:n,heightH:h+1,maxDrop:2,domainId});
   let samples=0,maxResidual=0,prev=waypoints[0][2];
   for(let k=1;k<waypoints.length;k++){
    const a=waypoints[k-1],b=waypoints[k],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.1);
    for(let j=0;j<=steps;j++){
     const t=j/steps,e=a[0]+(b[0]-a[0])*t,n=a[1]+(b[1]-a[1])*t;
     const hit=at(e,n,prev);check(hit,'missing deck support '+e+','+n);prev=hit!.topH;
     for(const [de,dn] of [[0,0],[.27,0],[-.27,0],[0,.27],[0,-.27]]){
      const h=at(e+de,n+dn,prev);check(h,'missing five-point sample');
      const hs=visualHeights(e+de,n+dn),res=Math.min(...hs.map(y=>Math.abs(y-h!.topH)));
      check(res<.001,'V/S residual '+res);maxResidual=Math.max(maxResidual,res);samples++;
     }
    }
   }
   const a=waypoints[0],start=at(a[0],a[1],a[2])!,sim=new LocalWalkSim({east:a[0],north:a[1],height:start.topH},support);sim.setDomainId(domainId);
   let frames=0,metres=0,maxStep=0;
   for(const [e,n] of [waypoints[1],waypoints[2],waypoints[1],waypoints[0]]){
    for(let k=0;k<5000;k++){
     const p=sim.pose,dx=e-p.east,dy=n-p.north,d=Math.hypot(dx,dy);if(d<.005)break;
     const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
     sim.update(1/60,{right:dx/d*m,forward:dy/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     const q=sim.pose;frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);maxStep=Math.max(maxStep,Math.abs(q.height-p.height));
     check(q.grounded,'ridge airborne');check(sim.blockedCount===0,'ridge blocked '+JSON.stringify(q));
    }
    check(Math.hypot(sim.pose.east-e,sim.pose.north-n)<.005,'ridge endpoint failed');
   }
   const views=[];
   for(const [e,n,h] of waypoints){camera.setPosition(e+7,h+7,-n+9);camera.lookAt(new Vec3(e,h,-n));await capture();const f=await capture();views.push({draws:f.draws,visible:f.pixels.some((v,i)=>v!==blank[i])})}
   check(views.every(v=>v.draws>0&&v.visible),'ridge not visible');
   check(support.query({east:a[0],north:a[1],heightH:start.topH+.1,maxDrop:.3,domainId:'wrong-domain'})===null,'cross-domain deck leak');
   lease.release();containers.clear();
   check(support.size===0&&support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0&&app.root.children.length===roots,'ridge lease leak');
   check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'ridge GPU leak');
   check(support.query({east:a[0],north:a[1],heightH:start.topH+.1,maxDrop:.3,domainId})===null,'retired deck still supported');
   // A mismatched pin must be rejected before any decoded V is installed.
   let rejected=false;
   try{await containers.load({assetId:'x02-invalid-hash',uri:pin.uri,byteLength:pin.bytes,contentHash:'0'.repeat(64),verifiedPins:[pin]})}catch{rejected=true}
   check(rejected&&containers.residencyDiagnostics.liveInstances===0,'bad glTF pin admitted');
   return {renderer,authority:'none',rejected,triangles:triangles.length,sourceSupport:s,verified,samples,maxResidual,frames,metres,maxStep,blocked:sim.blockedCount,views,after:0};
  }finally{lease.release();containers.clear()}
 }finally{app.destroy();canvas.remove()}
}
