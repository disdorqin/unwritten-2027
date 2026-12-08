/** Actual source corridors on the sole public resource interfaces.
 * Original two transit domain identities preserved. No server authority. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {loadOriginalR30Corridors} from '../../../src/client/engine/world/original-r30-corridors';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
import {r30LinkPoint,r30LinkPassage} from '../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
type P=readonly [number,number,number];
export async function runOriginalR30Corridors(){
 const intake=await loadOriginalR30Corridors(),{registry,links,envelope,visualDependencies}=intake;
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info');
 const renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('original-r30-camera');camera.addComponent('camera',{clearColor:new Color(.02,.03,.04),nearClip:.05,farClip:180,fov:75});app.root.addChild(camera);
 const light=new Entity('original-r30-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const containers=new ContainerRegistry(app,0,0),support=new SupportIndex();
 containers.enableVerifiedTextureSharing(envelope.resources);
 const common={app,support,containers,assetBaseUrl:'/models',visualDependencies,yieldFrame:async()=>{},maxInstancesPerFrame:32,worksetBudget:{visualBytes:4*1024*1024,supportBytes:4*1024*1024,predictedBytes:0,predictedChunks:0}};
 const loader=new DomainLoader({...common,planner:new ChunkStreamPlanner()});loader.index(registry);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 const empty=()=>support.diagnostics.analyticSurfaces===0&&support.size===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0;
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,buffers=new Set(device.buffers),textures=new Set(device.textures),roots=app.root.children.length;
  // Bad S bytes must prevent the owner from becoming ready, not publish V only.
  const bad=new DomainLoader({...common,planner:new ChunkStreamPlanner(),fetchSidecarBytes:async(uri,_base,signal)=>{
   const bytes=await (await fetch(uri,{signal})).arrayBuffer();new Uint8Array(bytes)[0]^=1;return bytes;
  }});bad.index(registry);
  let badDenied=false;try{const l=await bad.stageWorkset([links[0].chunkId]);l.release()}catch{badDenied=true}
  check(badDenied&&empty()&&bad.worksetBudgetDiagnostics!.reservations===0,'bad corridor support admitted');
  const leases:Awaited<ReturnType<DomainLoader['stageWorkset']>>[]=[];
  try{
   for(const r of links)leases.push(await loader.stageWorkset([r.chunkId]));
   check(leases.every(l=>l.ready())&&support.diagnostics.analyticSurfaces===4&&containers.residencyDiagnostics.liveInstances===2,'two original domains not ready');
   const budget=loader.worksetBudgetDiagnostics!;
   check(budget.reservations===2&&budget.visualBytes===links.reduce((n,l)=>n+l.visual.bytes,0)&&budget.supportBytes===links.reduce((n,l)=>n+l.support.bytes,0),'original corridor exact V/S budget mismatch');
   const rows=[];
   for(const r of links){
    const l=r.parameters,domainId=r.domainId,root=loader.getSlot(r.chunkId)!.mounted!.roots[0];
    const mis=(root.findComponents('render') as RenderComponent[]).flatMap(c=>c.meshInstances??[]);
    const floor=mis.find(m=>m.node.name==='depth-link-floor');check(floor,'decoded floor missing');
    const instanceRows=r.colorBatches.map(b=>{const mi=mis.find(m=>m.node.name===b.name);check(mi&&mi.instancingCount===b.count,'decoded original color batch count '+b.name);return {name:b.name,count:mi!.instancingCount}});
    check(instanceRows.reduce((n,m)=>n+m.count,0)+3===r.originalInstances,'original placement count mismatch');
    const pos:number[]=[],ind:number[]=[];check(floor!.mesh,'decoded floor mesh missing');floor!.mesh!.getPositions(pos);floor!.mesh!.getIndices(ind);
    const pts:P[]=[],tmp=new Vec3();
    for(let i=0;i<pos.length;i+=3){floor!.node.getWorldTransform().transformPoint(tmp.set(pos[i],pos[i+1],pos[i+2]),tmp);pts.push([tmp.x,-tmp.z,tmp.y])}
    const tris:P[][]=[];for(let i=0;i<(ind.length||pts.length);i+=3)tris.push([0,1,2].map(k=>pts[ind.length?ind[i+k]:i+k]));
    check(tris.length===r.floorTriangles,'decoded floor triangle count mismatch');
    const heights=(e:number,n:number)=>{
     const hs:number[]=[];for(const [a,b,c] of tris){const det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(det)<1e-9)continue;
      const u=((b[1]-c[1])*(e-c[0])+(c[0]-b[0])*(n-c[1]))/det,v=((c[1]-a[1])*(e-c[0])+(a[0]-c[0])*(n-c[1]))/det,w=1-u-v;if(Math.min(u,v,w)>=-1e-6)hs.push(u*a[2]+v*b[2]+w*c[2])}
     return hs;
    };
    let samples=0,maxS=0,maxV=0;
    for(let i=0;i<=Math.ceil(l.length*4);i++)for(const lane of [-1,0,1]){
     const t=Math.min(l.length,i/4),p=r30LinkPoint(l,t,lane)!,q={...p,domainId,heightH:p.height+.04,maxDrop:.08};
     const hit=support.query(q),passage=r30LinkPassage(l,p.east,p.north,.27,1.8);check(hit&&passage,'original legal foot unsupported '+JSON.stringify({r:r.id,t,lane,p,hit,passage}));
     check(!support.bodyBlocked({...q,standH:p.height,radius:.27,bodyHeight:1.8}),'original legal body blocked '+JSON.stringify({r:r.id,t,lane}));
     maxS=Math.max(maxS,Math.abs(hit!.topH-p.height));
     // V ray 1mm inside the exact end (float32 boundary convention).
     const inner=r30LinkPoint(l,Math.max(.001,Math.min(l.length-.001,t)),lane)!;
     const err=Math.min(...heights(inner.east,inner.north).map(h=>Math.abs(h-inner.height)));check(err<.001,'decoded original V floor mismatch '+err);
     maxV=Math.max(maxV,err);samples++;
    }
    check(maxS<.001,'source S height mismatch');
    const middle=r30LinkPoint(l,l.length/2)!,side=r30LinkPoint(l,l.length/2,1.65)!;
    check(support.query({...middle,domainId:'town',heightH:middle.height+.04,maxDrop:.08})===null,'wrong domain leaked support');
    check(support.bodyBlocked({...side,domainId,standH:side.height,radius:.27,bodyHeight:1.8}),'actual side wall absent');
    check(support.bodyBlocked({...middle,domainId,standH:middle.height,radius:.27,bodyHeight:3.8}),'actual roof absent');
    const routes=[];let totalMetres=0,totalFrames=0;
    for(const lane of [-1,0,1])for(const reverse of [false,true]){
     const pts=[[.25,lane],[l.length*.30,lane],[l.length*.55,-lane],[l.length*.8,-lane],[l.length-.25,lane]].map(([t,k])=>r30LinkPoint(l,t,k)!);
     if(reverse)pts.reverse();
     const sim=new LocalWalkSim(pts[0],support);sim.setDomainId(domainId);
     let frames=0,metres=0,maxError=0;
     for(const target of pts.slice(1)){
      for(let k=0;k<Math.ceil(l.length/(WALK_METRES_PER_SECOND/60))+80;k++){
       const p=sim.pose,dx=target.east-p.east,dn=target.north-p.north,d=Math.hypot(dx,dn);if(d<.005)break;
       const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
       const q=sim.update(1/60,{right:dx/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
       const expected=r30LinkPassage(l,q.east,q.north,.27,1.8);
       check(q.grounded&&sim.blockedCount===0&&expected,'original corridor actual walk blocked '+JSON.stringify({r:r.id,lane,reverse,q}));
       maxError=Math.max(maxError,Math.abs(q.height-expected!.floor));
      }
      check(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.005,'corridor target not reached');
     }
     check(maxError<.08,'corridor actual height deviation '+maxError);routes.push({lane,reverse,frames,metres,maxError,blocked:sim.blockedCount});totalMetres+=metres;totalFrames+=frames;
    }
    const views=[];
    for(const t of [1,l.length/2,l.length-2]){
     const p=r30LinkPoint(l,t)!,target=r30LinkPoint(l,t<l.length-3?t+2:t-2)!;
     camera.setPosition(p.east,p.height+1.6,-p.north);camera.lookAt(new Vec3(target.east,target.height+1.4,-target.north));
     await capture();const f=await capture();check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'original corridor view invisible');views.push(f.draws);
    }
    rows.push({id:r.id,domainId,instances:r.originalInstances,decodedColorBatches:instanceRows,triangles:tris.length,samples,maxS,maxV,routes,totalFrames,totalMetres,views});
   }
   // Independently retire first domain while other one remains walkable.
   leases[0].release();
   const r=links[1],p=r30LinkPoint(r.parameters,r.parameters.length/2)!;
   check(!leases[0].ready()&&leases[1].ready()&&support.diagnostics.analyticSurfaces===2&&loader.worksetBudgetDiagnostics!.reservations===1&&support.query({...p,domainId:r.domainId,heightH:p.height+.04,maxDrop:.08}),'source retirement broke other transit domain');
   leases[1].release();containers.clear();await capture();
   check(empty()&&app.root.children.length===roots,'original corridor release leak');
   check([...device.buffers].every(b=>buffers.has(b))&&[...device.textures].every(t=>textures.has(t)),'original corridor GPU release leak');
   return {renderer,rows,budget,badDenied,independentRetirement:true,after:0,authority:'none'};
  }finally{for(const l of leases.reverse())l.release()}
 }finally{containers.clear();app.destroy();canvas.remove()}
}
