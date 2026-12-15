import {Application,Color,Entity,StandardMaterial,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {ContainerRegistry,type LoadKey} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
import {createOriginalReturnRoom} from '../../../src/client/engine/physics/original-return-room';
import {createOriginalMineReturnLink} from '../../../src/client/engine/physics/original-mine-return-link';
import {verifyOriginalFirstShaftManifest,originalFirstShaftManifestPin} from '../../../src/client/engine/world/original-first-shaft';
import {originalReturnUpperPin,leaseOriginalReturnUpper} from '../../../src/client/engine/physics/original-return-upper';
import {prepareOriginalReturnShaftReview,originalReturnShaftManifestPin} from '../../../src/client/engine/world/original-return-shaft';
const check=(v:unknown,msg:string)=>{if(!v)throw Error(msg)};
export async function runOriginalReturnShaft(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.65,.65,.65);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('return-review-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:160,fov:75});app.root.addChild(camera);
 const light=new Entity('return-review-light');light.addComponent('light',{type:'directional',intensity:1,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0),signal=new AbortController();
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 const bytes=async(uri:string)=>{const res=await fetch(uri);check(res.ok,'missing '+uri);return res.arrayBuffer()};
 try{
  await capture();const blank=(await capture()).pixels,roots=app.root.children.length,buffers=new Set(device.buffers),textures=new Set(device.textures);
  const manifestBytes=await bytes(originalReturnShaftManifestPin.uri),policyBytes=await bytes('/models/world-v4/legacy/c-original-return-room-policy-r1.json'),upperBytes=await bytes(originalReturnUpperPin.uri);
  const args={app,containers,support,manifestBytes,policyBytes,upperBytes,signal:signal.signal,chunkId:'return-review'};
  const staged=await prepareOriginalReturnShaftReview(args);
  try{
   check(!staged.parent.parent&&support.diagnostics.analyticSurfaces===0,'staging published V/S early');
   const v=staged.visual,m=staged.manifest;
   const clockBytes=await bytes(m.sourceClock.uri);
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',clockBytes)),x=>x.toString(16).padStart(2,'0')).join('');
   check(digest===m.sourceClock.sha256&&clockBytes.byteLength===m.sourceClock.bytes,'source clock pin mismatch');
   const clock=JSON.parse(new TextDecoder().decode(clockBytes));check(clock.length===502,'source clock samples missing');
   staged.mountIsolatedReview();const renders=staged.parent.findComponents('render') as RenderComponent[];
   check(renders.length>=24&&support.diagnostics.analyticSurfaces===2,'V/S absent');
   let maxError=0;
   for(const row of clock){
    const dock=row.direction==='up'?'underground/mine':'west',toDomain=dock==='west'?'underground/mine':'west';
    const pose=v.updateAccepted(dock,{id:1,fromDomain:dock,toDomain,departedAt:0,travelMs:25000},row.progress*25000);
    const actual=v.cage.getPosition().y;
    maxError=Math.max(maxError,Math.abs(actual-row.height));
    check(Math.abs(pose.height-row.height)<1e-10&&Math.abs(actual-row.height)<1e-4&&v.hatch.enabled===row.hatch&&v.guard.enabled===row.guard&&v.gates.every((g,i)=>g.enabled===row.gates[i]),'source clock visual mismatch '+JSON.stringify({row,actual,pose}));
   }
   const view=async(e:number,n:number,h:number,look:Vec3)=>{camera.setPosition(e,h,-n);camera.lookAt(look);await capture();const frame=await capture();check(frame.draws>0&&frame.pixels.some((p,i)=>p!==blank[i]),'blank shaft view');return frame};
   v.apply('up',0);const a=m.geometry.lower,look=new Vec3(m.geometry.axis.east,a.height+1,-m.geometry.axis.north),lower=await view(a.east,a.north,a.height+1.6,look);
   const mineRoot=staged.parent.findByName('original-return-mine-cut') as Entity;
   const mineComponents=mineRoot.findComponents('render') as RenderComponent[];
   const mineInstance=mineComponents.flatMap(r=>r.meshInstances??[])[0];
   const sourceMaterial=mineInstance?.material;
   const mineMaterialAudit=sourceMaterial instanceof StandardMaterial?{type:sourceMaterial.constructor.name,name:sourceMaterial.name,useLighting:sourceMaterial.useLighting,
    useMetalness:sourceMaterial.useMetalness,metalness:sourceMaterial.metalness,gloss:sourceMaterial.gloss,
    diffuse:[sourceMaterial.diffuse.r,sourceMaterial.diffuse.g,sourceMaterial.diffuse.b],
    emissive:[sourceMaterial.emissive.r,sourceMaterial.emissive.g,sourceMaterial.emissive.b],
    diffuseMap:!!sourceMaterial.diffuseMap,normalMap:!!sourceMaterial.normalMap,lightMap:!!sourceMaterial.lightMap}:undefined;
   let materialTrial:{changedPixelFraction:number;png:string}|undefined;
   if(sourceMaterial instanceof StandardMaterial&&mineInstance){
    const candidate=sourceMaterial.clone();candidate.gloss=0;candidate.metalness=0;candidate.specular.set(0,0,0);candidate.update();mineInstance.material=candidate;
    try{const frame=await view(a.east,a.north,a.height+1.6,look);let changed=0;
     for(let i=0;i<lower.pixels.length;i+=4)if(Math.max(Math.abs(lower.pixels[i]!-frame.pixels[i]!),Math.abs(lower.pixels[i+1]!-frame.pixels[i+1]!),Math.abs(lower.pixels[i+2]!-frame.pixels[i+2]!))>8)changed++;
     materialTrial={changedPixelFraction:changed/(lower.pixels.length/4),png:canvas.toDataURL('image/png')};
    }finally{mineInstance.material=sourceMaterial;candidate.destroy();}
   }
   if(!mineMaterialAudit)throw Error('missing mine material audit');
   v.apply('up',.5);const midY=v.cage.getPosition().y,mid=await view(m.geometry.axis.east+.1,m.geometry.axis.north,midY+1.6,new Vec3(m.geometry.axis.east+.8,midY+.9,-m.geometry.axis.north));
   v.apply('up',1);const b=m.geometry.upper,upper=await view(b.east,b.north,b.height+1.6,new Vec3(m.geometry.axis.east,b.height+1,-m.geometry.axis.north));
   // Check decoded V rather than merely source geometry or a box. Only the
   // original cut surfaces and the authored receiving-room shell may supply floors.
   type P=[number,number,number];
   const readTriangles=(owner:Entity,nearOnly=false)=>{
    const triangles:P[][]=[],tmp=new Vec3();
    for(const comp of owner.findComponents('render') as RenderComponent[])for(const mi of comp.meshInstances??[]){
     const ps:number[]=[],indices:number[]=[];if(!mi.mesh)throw Error('missing decoded shaft mesh');mi.mesh.getPositions(ps);mi.mesh.getIndices(indices);
     const verts:P[]=[];
     for(let i=0;i<ps.length;i+=3){mi.node.getWorldTransform().transformPoint(tmp.set(ps[i],ps[i+1],ps[i+2]),tmp);verts.push([tmp.x,-tmp.z,tmp.y])}
     const n=indices.length||verts.length;
     for(let i=0;i<n;i+=3){
      const tri=[verts[indices.length?indices[i]:i],verts[indices.length?indices[i+1]:i+1],verts[indices.length?indices[i+2]:i+2]];
      if(nearOnly&&(Math.min(...tri.map(p=>p[0]))>m.geometry.axis.east+4||Math.max(...tri.map(p=>p[0]))<m.geometry.axis.east-4||Math.min(...tri.map(p=>p[1]))>m.geometry.axis.north+4||Math.max(...tri.map(p=>p[1]))<m.geometry.axis.north-4))continue;
      triangles.push(tri);
     }
    }return triangles;
   };
   const heights=(triangles:P[][],e:number,n:number)=>{
    const hs:number[]=[];
    for(const [a,b,c] of triangles){
     const det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(det)<1e-9)continue;
     const u=((b[1]-c[1])*(e-c[0])+(c[0]-b[0])*(n-c[1]))/det,v=((c[1]-a[1])*(e-c[0])+(a[0]-c[0])*(n-c[1]))/det,w=1-u-v;
     if(Math.min(u,v,w)>=-1e-6)hs.push(u*a[2]+v*b[2]+w*c[2]);
    }return hs;
   };
   const surface=readTriangles(staged.parent.findByName('original-return-surface-cut') as Entity,true);
   const ground=m.geometry.axis,cs=Math.cos(m.geometry.yaw),sn=Math.sin(m.geometry.yaw);
   let holeRays=0;
   for(const x of [-.85,0,.85])for(const z of [-.85,0,.85]){
    check(!heights(surface,ground.east+cs*x+sn*z,ground.north+sn*x-cs*z).some(h=>Math.abs(h-ground.height)<.1),'cut ground aperture filled');holeRays++;
   }
   const topResidual=Math.min(...heights(surface,b.east,b.north).map(h=>Math.abs(h-b.height)));check(topResidual<.002,'upper actual approach floor missing '+topResidual);
   const mine=readTriangles(staged.parent.findByName('original-return-mine-cut') as Entity);
   const shell=readTriangles(staged.parent.findByName('r30-return-relocation-sealed-rock') as Entity);
   const floorTriangles=[...mine,...shell];
   const next=createOriginalReturnRoom(staged.policy),[x,,z]=staged.policy.plan.approach;
   const path=[...staged.policy.plan.path.slice(0,-1),[x,staged.policy.plan.path.at(-1)![1]] as const,[x,z] as const].map(([x,z])=>next.toWorld(x,z));
   let floorSamples=0,maxFloorResidual=0;
   for(let k=1;k<path.length;k++){
    const a=path[k-1],b=path[k],count=Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.12);
    for(let j=0;j<=count;j++){
     const t=j/count,e=a.east+(b.east-a.east)*t,n=a.north+(b.north-a.north)*t,h=a.height+(b.height-a.height)*t;
     const residual=Math.min(...heights(floorTriangles,e,n).map(y=>Math.abs(y-h)));
     check(residual<.002,'decoded room floor mismatch '+JSON.stringify({e,n,h,residual}));maxFloorResidual=Math.max(maxFloorResidual,residual);floorSamples++;
    }
   }
   const sim=new LocalWalkSim(path[0],support);sim.setDomainId('underground/mine');let frames=0,metres=0;
   for(const target of [...path.slice(1),...path.slice(0,-1).reverse()]){
    for(let k=0;k<3000;k++){const p=sim.pose,dx=target.east-p.east,dy=target.north-p.north,d=Math.hypot(dx,dy);if(d<.005)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=sim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);check(sim.blockedCount===0,'receiving room blocked')}
    check(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.005&&Math.abs(sim.pose.height-target.height)<.001,'receiving room endpoint mismatch');
   }
   check(support.query({east:a.east,north:a.north,heightH:a.height+.1,maxDrop:.5,domainId:'west'})===null,'wrong domain admitted');
   const up=staged.upper,upperSim=new LocalWalkSim(up.bend,support);upperSim.setDomainId('west');
   let upperFrames=0,upperMetres=0,maxUpperResidual=0;
   for(const target of [up.approach,up.bend]){
    for(let k=0;k<3000;k++){const p=upperSim.pose,dx=target.east-p.east,dy=target.north-p.north,d=Math.hypot(dx,dy);if(d<.005)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=upperSim.update(1/60,{forward:dy/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});upperFrames++;upperMetres+=Math.hypot(q.east-p.east,q.north-p.north);check(upperSim.blockedCount===0,'upper approach blocked');maxUpperResidual=Math.max(maxUpperResidual,Math.abs(q.height-target.height))}
    check(Math.hypot(upperSim.pose.east-target.east,upperSim.pose.north-target.north)<.005,'upper endpoint mismatch');
   }
   check(maxUpperResidual<.002,'upper route height mismatch');
   check(support.bodyBlocked({east:up.axis.east,north:up.axis.north,standH:up.axis.height,radius:.27,domainId:'west'}),'well ordinary movement not blocked');
   check(support.query({east:up.axis.east,north:up.axis.north,heightH:up.axis.height+.1,maxDrop:.5,domainId:'west'})===null,'well false support');
   check(support.query({east:up.approach.east,north:up.approach.north,heightH:up.approach.height+.1,maxDrop:.5,domainId:'underground/mine'})===null,'upper wrong domain');
   // Join the exact original mine-cut rock to the original pool art and
   // relocated receiving room. No second rock, fake shore or floor proxy.
   const first=await verifyOriginalFirstShaftManifest(await bytes(originalFirstShaftManifestPin.uri)),pin=first.assets.find(p=>p.id==='pool-rail-wreck')!;
   const poolKey:LoadKey={assetId:'review:old-pool-rail-wreck',uri:pin.uri,revision:pin.sha256,contentHash:pin.sha256,byteLength:pin.bytes,verifiedPins:[pin]};
   const poolContainer=await containers.load(poolKey);
   check(containers.acquire(poolKey),'pool V lease unavailable');
   const poolEntity=poolContainer.instantiate('actual-old-pool-rail-wreck');
   staged.parent.addChild(poolEntity);
   // The original gallery floorStrip alternates rock and actual rail faces.
   // At rail gauge ±0.5m the rail is the original floor, not a decoration
   // or a proxy. Do not include water or wreck meshes in S correspondence.
   const rail=poolEntity.findByName('underground-mine-rail') as Entity;check(rail,'original rail floor strips missing');
   const linkFloorTriangles=[...floorTriangles,...readTriangles(rail)];
   const link=createOriginalMineReturnLink(staged.policy,'return-review'),releaseLink=support.registerSurface(link.provider);
   let linkFrames=0,linkMetres=0,fallFrames=0,linkSamples=0,maxLinkResidual=0;
   const linkViews:number[]=[];
   try{
    const route=link.waypoints;
    for(let k=1;k<route.length;k++){
     const a=route[k-1],b=route[k],count=Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.1);
     for(let j=0;j<=count;j++){
      const t=j/count,e=a.east+(b.east-a.east)*t,n=a.north+(b.north-a.north)*t;
      const hit=support.query({east:e,north:n,heightH:Math.max(a.height,b.height)+.1,maxDrop:2,domainId:'underground/mine'});
      check(hit,'old link missing S');
      const residual=Math.min(...heights(linkFloorTriangles,e,n).map(h=>Math.abs(h-hit!.topH)));
      check(residual<.002,'old link decoded floor mismatch '+JSON.stringify({e,n,residual}));maxLinkResidual=Math.max(maxLinkResidual,residual);linkSamples++;
     }
    }
    const ls=new LocalWalkSim(first.geometry.pool,support);ls.setDomainId('underground/mine');
    const idle={forward:0,right:0,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false};
    for(let k=0;k<120;k++){ls.update(1/60,idle);fallFrames++;if(ls.pose.grounded&&Math.abs(ls.pose.height-link.poolBed.height)<.001)break}
    check(ls.pose.grounded&&Math.abs(ls.pose.height-link.poolBed.height)<.001,'pool bed contact absent');
    for(const target of [...route.slice(1),...route.slice(0,-1).reverse()]){
     for(let k=0;k<3000;k++){const p=ls.pose,dx=target.east-p.east,dn=target.north-p.north,d=Math.hypot(dx,dn);if(d<.005)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=ls.update(1/60,{...idle,forward:dn/d*m,right:dx/d*m});linkFrames++;linkMetres+=Math.hypot(q.east-p.east,q.north-p.north);check(ls.blockedCount===0,'old link blocked '+JSON.stringify(q))}
     check(Math.hypot(ls.pose.east-target.east,ls.pose.north-target.north)<.005&&Math.abs(ls.pose.height-target.height)<.001,'old link endpoint mismatch');
    }
    for(const [i,j] of [[0,1],[1,2],[2,3],[3,4]]){
     const a=route[i],b=route[j];linkViews.push((await view(a.east,a.north,a.height+1.6,new Vec3(b.east,b.height+1,-b.north))).draws);
    }
   }finally{releaseLink();containers.disposeInstance(poolContainer,poolEntity);containers.release(poolKey);containers.unload(poolKey)}
   const stats={renderer,renders:renders.length,clock:clock.length,maxError,views:[lower.draws,mid.draws,upper.draws],holeRays,topResidual,floorSamples,maxFloorResidual,metres,frames,upperFrames,upperMetres,maxUpperResidual,linkFrames,linkMetres,fallFrames,linkSamples,maxLinkResidual,linkViews,mineMaterialAudit,materialTrial,blocked:0,authority:'none'};
   staged.release();await capture();check(support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===roots,'return retirement leaked');
   const extraBuffers=[...device.buffers].filter(b=>!buffers.has(b)),extraTextures=[...device.textures].filter(t=>!textures.has(t));
   // Actual second preparation: partial S conflict must roll back only the
   // new owner, and cancelled detached staging must not survive.
   const previous=leaseOriginalReturnUpper(support,up,args.chunkId);
   try{
    const conflict=await prepareOriginalReturnShaftReview(args);let rejected=false;
    try{conflict.mountIsolatedReview()}catch{rejected=true}finally{conflict.release()}
    check(rejected&&support.diagnostics.analyticSurfaces===1&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===roots,'partial S conflict leaked or revoked source');
   }finally{previous()}
   const cancelled=new AbortController(),pending=await prepareOriginalReturnShaftReview({...args,signal:cancelled.signal});
   cancelled.abort();let refused=false;try{pending.mountIsolatedReview()}catch{refused=true}
   check(refused&&support.diagnostics.analyticSurfaces===0&&containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===roots,'cancelled shaft workset leaked');
   const bad=upperBytes.slice(0);new Uint8Array(bad)[10]^=1;let badRejected=false;
   try{await prepareOriginalReturnShaftReview({...args,upperBytes:bad})}catch{badRejected=true}
   check(badRejected&&containers.residencyDiagnostics.liveInstances===0,'tampered upper sidecar admitted');
   await capture();check([...device.buffers].every(b=>buffers.has(b))&&[...device.textures].every(t=>textures.has(t)),'reentry retirement leaked device resources');
   return {...stats,after:0,extraBuffers:extraBuffers.length,extraTextures:extraTextures.length,conflictRollback:true,cancelRollback:true,badPinRejected:true};
  }finally{staged.release();containers.clear()}
 }finally{app.destroy();canvas.remove()}
}
