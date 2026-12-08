/** Isolated actual geometry-only review. Never inserts fabricated old floor
 * witnesses, changes the original source, or authorizes player entry. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {loadCandidateRegistry,loadCandidateApertureReview,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry';
import {DomainLoader,type PreparedWorkset,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry,type LoadKey} from '../../../src/client/engine/assets/registry';
import {originalMineAperturePin,verifyOriginalMineApertureOwner,createOriginalMineApertureOwner} from '../../../src/client/engine/physics/original-mine-aperture-owner';
import {originalDeepAperturePins,verifyOriginalDeepApertureOwner,createOriginalDeepApertureOwner,type DeepApertureGroup} from '../../../src/client/engine/physics/original-deep-aperture-owner';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const root='/models/world-v4/underground/runtime/';
const pins=[
 ['mine','edebe77aa8e1d0932ff2bd5fa9b7311d5d6c9141559a08a7dd246b081c0ecbb4'],
 ['river','fc13187fdad490dea1ca86260e6d9eed7b44e6287ad7a23035ae2c3898731eca'],
 ['city','ec81d971823e351c85f37d0b9a059a5defb257e5b158c991c99f083e166dd253'],
 ['palace','02465502af6b03ef7df1f36bae04729e49641341dd7cd37b3093f7d149ce8332']
];
const foot=(p:number[])=>({east:p[0],north:p[1],height:p[2]});
const dist=(p:number[],q:number[])=>Math.hypot(p[0]-q[0],p[1]-q[1]);
export async function runApertureReview(joinOldMine:boolean|DeepApertureGroup=false){
 const base=await loadCandidateRegistry({envelopeUri:root+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'});
 const deps=await loadCandidateVisualDependencies({uri:root+'c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},base.envelope);
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info');
 const renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('aperture-camera');camera.addComponent('camera',{clearColor:new Color(.02,.03,.04),nearClip:.05,farClip:400,fov:75});app.root.addChild(camera);
 const light=new Entity('aperture-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 const same=(a:Uint8Array,b:Uint8Array)=>a.every((v,i)=>v===b[i]);
 const show=async(pos:Vec3,target:Vec3)=>{camera.setPosition(pos);camera.lookAt(target);await capture();return capture()};
 app.start();
 try{
  await capture();const background=(await capture()).pixels,initialBuffers=new Set(device.buffers),initialTextures=new Set(device.textures),initialRoots=app.root.children.length;
  const rows=[];
  for(const [group,hash] of (joinOldMine===true?pins.slice(0,1):joinOldMine?pins.filter(p=>p[0]===joinOldMine):pins)){
   const selectionId='c-aperture-'+group+'-review',pin={selectionId,envelopeUri:root+selectionId+'.envelope.json',envelopeSha256:hash};
   let normalDenied=false,wrongBaseDenied=false;
   try{await loadCandidateRegistry(pin)}catch(e){normalDenied=String(e).includes('scope not admitted')}
   try{await loadCandidateApertureReview(pin,{...base,envelope:{...base.envelope,registrySha256:'0'.repeat(64)}})}catch(e){wrongBaseDenied=String(e).includes('scope/base mismatch')}
   check(normalDenied&&wrongBaseDenied,'aperture admitted by normal or wrong base');
   const review=await loadCandidateApertureReview(pin,base),e=review.envelope,owner=e.ownerChunk,domainId=e.domainId;
   const oldRegistry:CompiledRegistry={...base.registry,chunks:base.registry.chunks.filter(c=>c.chunkId===owner)};
   const newRegistry=review.registry;
   const support=new SupportIndex();
   const oldSource=joinOldMine===true?await verifyOriginalMineApertureOwner(await (await fetch(originalMineAperturePin.uri)).arrayBuffer()):undefined;
   const deepSource=typeof joinOldMine==='string'?await verifyOriginalDeepApertureOwner(joinOldMine,await (await fetch(originalDeepAperturePins[joinOldMine].uri)).arrayBuffer()):undefined;
   const joined=!!(oldSource||deepSource);
   let closedWallBlocked=false,openWallClear=false,sourceFootReady=false,sourceRollback=false;
   const limits={visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0};
   // No global source mutation or concurrent owner copies. All three mounts
   // use the same App, real V/S and explicit retirement.
   const mount=async(open:boolean)=>{
    const containers=new ContainerRegistry(app,0,0);
    containers.enableVerifiedTextureSharing(open?e.resources:base.envelope.resources);
    const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,visualDependencies:open?review.visualDependencies:deps,worksetBudget:limits});
    loader.index(open?newRegistry:oldRegistry);
    const lease=await loader.stageWorkset([owner]);
    check(lease.ready(),'owner not ready '+group);
    const roots=loader.getSlot(owner)!.mounted!.roots;
    let retireSource=()=>{};
    if(oldSource||deepSource){
     const source=oldSource?createOriginalMineApertureOwner(oldSource,'old-mine',open?'open-review':'closed'):createOriginalDeepApertureOwner(deepSource!,'old-deep',open?'open-review':'closed'),p=source.visual;
     const key:LoadKey={assetId:'review:old-mine-rock',uri:p.uri,revision:p.sha256,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[p]};
     const entry=await containers.load(key);check(containers.acquire(key),'old source V missing');
     const node=entry.instantiate('actual-old-mine-rock');const release=source.lease(support);app.root.addChild(node);
     retireSource=()=>{release();containers.disposeInstance(entry,node);containers.release(key);containers.unload(key)};
     const q={...foot([...source.boundary]),standH:source.boundary[2],radius:.27,bodyHeight:1.8,domainId};
     const blocked=support.bodyBlocked(q);
     if(open)openWallClear=!blocked;else closedWallBlocked=blocked;
     sourceFootReady=!!support.query({...foot([...source.oldSafeFoot]),heightH:source.oldSafeFoot[2]+.02,maxDrop:.04,domainId});
     check(sourceFootReady,'actual old source foot missing');
    }
    const stats={v:containers.residencyDiagnostics.liveInstances,s:support.size,encoded:loader.worksetBudgetDiagnostics!.visualBytes};
    check(roots.length+(joined?1:0)===stats.v&&stats.v===(open?newRegistry:oldRegistry).chunks[0].instances.length+(joined?1:0)&&stats.s>0,'owner V/S identity');
    const retire=()=>{
     retireSource();lease.release();containers.clear();
     check(!lease.ready()&&support.size===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0&&containers.textureSharingDiagnostics!.references===0&&app.root.children.length===initialRoots,'owner retirement leaked '+group);
     check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'device retirement leaked '+group);
    };
    return {loader,lease,containers,roots,stats,retire};
   };
   const old=await mount(false);
   const meshes=old.roots.flatMap(r=>(r.findComponents('render') as RenderComponent[]).flatMap(c=>c.meshInstances??[]));
   const bounds=meshes.reduce((b,m)=>{b.add(m.aabb);return b},meshes[0].aabb.clone()),center=bounds.center.clone(),span=Math.max(3,bounds.halfExtents.length());
   const pos=center.clone().add(new Vec3(span*.8,span*1.1,span*.8));
   const prior=await show(pos,center);
   let collisionDenied=false;
   try{old.loader.index(newRegistry)}catch{collisionDenied=true}
   check(collisionDenied&&old.lease.ready()&&support.size===old.stats.s&&old.containers.residencyDiagnostics.liveInstances===old.stats.v,'duplicate owner mutation');
   check(same(prior.pixels,(await show(pos,center)).pixels),'duplicate owner damaged old V');
   const oldBoundary=e.links[1].point,closedBoundaryReady=old.lease.query({...foot(oldBoundary),domainId});
   old.retire();
   const opened=await mount(true);
   // Route starts on original geometry NOT mounted here. Detect the longest
   // actual continuous candidate-supported section without inventing floor.
   const route=e.worldRoute,forward=route.slice(0,Math.floor(route.length/2)+1);
   const samples:number[][]=[];
   for(let i=1;i<forward.length;i++){
    const a=forward[i-1],b=forward[i],n=Math.max(1,Math.ceil(dist(a,b)/.1));
    for(let j=0;j<=n;j++)samples.push(a.map((v,k)=>v+(b[k]-v)*j/n));
   }
   const supported=(p:number[])=>(joined?!!support.query({...foot(p),heightH:p[2]+.02,maxDrop:.04,domainId}):opened.lease.query({...foot(p),domainId}))&&!support.bodyBlocked({domainId,east:p[0],north:p[1],standH:p[2],radius:.27,bodyHeight:1.8});
   let best:number[][]=[],run:number[][]=[];
   for(const p of samples){if(supported(p)){run.push(p);if(run.length>best.length)best=run.slice()}else run=[]}
   // Keep away from a bare edge: query point support is not a full capsule.
   const selected=joined?samples:best.slice(4,-4);
   if(joined)check(best.length===samples.length&&openWallClear&&closedWallBlocked,'joined old source route not completely supported '+JSON.stringify({best:best.length,samples:samples.length,openWallClear,closedWallBlocked,miss:samples.filter(p=>!supported(p)).slice(0,20).map(p=>({p,s:!!support.query({...foot(p),heightH:p[2]+.02,maxDrop:.04,domainId}),b:support.bodyBlocked({domainId,east:p[0],north:p[1],standH:p[2],radius:.27,bodyHeight:1.8})}))}));
   check(selected.length>20,'no candidate-only continuous route '+group+' '+JSON.stringify({samples:samples.length,best:best.length}));
   const routePoints=[...selected,...selected.slice(0,-1).reverse()],sim=new LocalWalkSim(foot(routePoints[0]),support);sim.setDomainId(domainId);
   let frames=0,metres=0,maxHeightError=0,walkError='';
   for(let i=1;i<routePoints.length;i++){
    const target=routePoints[i];let reached=false;
    for(let j=0;j<30;j++){
     const p=sim.pose,dx=target[0]-p.east,dy=target[1]-p.north,d=Math.hypot(dx,dy);
     if(d<.005){reached=true;break}
     const mag=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));
     sim.update(1/60,{forward:dy/d*mag,right:dx/d*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
     const q=sim.pose;frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
     maxHeightError=Math.max(maxHeightError,Math.abs(q.height-target[2]));
     if(!q.grounded||Math.abs(q.height-target[2])>.07){walkError='lost support at '+i;break}
    }
    if(!reached){walkError||='blocked at '+i+' '+JSON.stringify(sim.pose);break}
   }
   const walkPass=!walkError&&sim.blockedCount===0&&dist([sim.pose.east,sim.pose.north],routePoints[0])<.005;
   const actual=opened.roots.flatMap(r=>(r.findComponents('render') as RenderComponent[]).flatMap(c=>c.meshInstances??[]));
   const bb=actual.reduce((b,m)=>{b.add(m.aabb);return b},actual[0].aabb.clone()),cc=bb.center.clone(),ss=Math.max(3,bb.halfExtents.length());
   const frame=await show(cc.clone().add(new Vec3(ss*.8,ss*1.1,ss*.8)),cc);
   check(frame.draws>0&&!same(frame.pixels,background),'actual open V invisible');
   const oldFootReady=opened.lease.query({...foot(e.links[1].oldSafeFoot!),domainId});
   opened.retire();
   const again=await mount(false),restored=same(prior.pixels,(await show(pos,center)).pixels);
   if(joined)sourceRollback=closedWallBlocked&&restored&&sourceFootReady;
   check(restored&&again.stats.v===old.stats.v&&again.stats.s===old.stats.s&&again.stats.encoded===old.stats.encoded,'closed rollback not exact');
   again.retire();
   rows.push({group,closedWallBlocked,openWallClear,sourceFootReady,sourceRollback,normalDenied,wrongBaseDenied,collisionDenied,closed:old.stats,open:opened.stats,closedBoundaryReady,oldFootReady,sourceSelectorCount:e.sourceSelectors.length,sourceReplacementCount:e.sourceReplacement.length,frames,metres,maxHeightError,blocked:sim.blockedCount,walkPass,walkError,samples:samples.length,supportedSamples:best.length,routeStart:routePoints[0],routeEnd:selected.at(-1),draws:frame.draws,restored});
  }
  return {renderer,rows,after:app.root.children.length-initialRoots,authority:'none'};
 }finally{app.destroy();canvas.remove()}
}
