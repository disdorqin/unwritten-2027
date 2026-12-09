/** All four reviewed alternative owners and actual original scoped V/S
 * in one PlayCanvas app, one DomainLoader, one support/asset/budget ledger.
 * No production grant, avatar authority, or old/new duplicate owners. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {loadJoinedUndergroundSelection,prepareJoinedApertureSource} from '../../../src/client/engine/world/joined-underground-selection';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const foot=(p:readonly number[])=>({east:p[0],north:p[1],height:p[2]});
export async function runJoinedUndergroundSelection(){
 const selection=await loadJoinedUndergroundSelection(['mine','river','city','palace']);
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info');
 const renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('joined-selection-camera');camera.addComponent('camera',{clearColor:new Color(.02,.03,.04),nearClip:.05,farClip:400,fov:75});app.root.addChild(camera);
 const light=new Entity('joined-selection-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 const containers=new ContainerRegistry(app,0,0),support=new SupportIndex();
 containers.enableVerifiedTextureSharing(selection.resources);
 const limits={visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0};
 const deps={app,support,containers,assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,visualDependencies:selection.visualDependencies,worksetBudget:limits};
 const loader=new DomainLoader({...deps,planner:new ChunkStreamPlanner()});
 loader.index(selection.registry);
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,roots=app.root.children.length,buffers=new Set(device.buffers),textures=new Set(device.textures);
  const sources=selection.oldSources,ids=sources.map(s=>s.ownerChunk),controller=new AbortController();
  const low=new DomainLoader({...deps,planner:new ChunkStreamPlanner(),worksetBudget:{...limits,visualBytes:1}});low.index(selection.registry);
  let denied=false;try{await prepareJoinedApertureSource({...deps,loader:low,source:sources[0],signal:controller.signal})}catch(e){denied=String(e).includes('budget denied')}
  check(denied&&low.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0,'companion budget refused too late');
  const closed=await loadJoinedUndergroundSelection([]),closedLoader=new DomainLoader({...deps,planner:new ChunkStreamPlanner()});closedLoader.index(closed.registry);
  let closedDenied=false,contextDenied=false,sourceDenied=false;
  try{await prepareJoinedApertureSource({...deps,loader:closedLoader,source:sources[0],signal:controller.signal})}catch(e){closedDenied=String(e).includes('revision mismatch')}
  try{await prepareJoinedApertureSource({...deps,support:new SupportIndex(),loader,source:sources[0],signal:controller.signal})}catch(e){contextDenied=String(e).includes('context mismatch')}
  try{await prepareJoinedApertureSource({...deps,loader,source:{...sources[0]},signal:controller.signal})}catch(e){sourceDenied=String(e).includes('source not verified')}
  check(closedDenied&&contextDenied&&sourceDenied&&closedLoader.worksetBudgetDiagnostics!.reservations===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0,'companion accepted incorrect owner revision or runtime context');
  const stage=(source:typeof sources[number],signal=controller.signal)=>prepareJoinedApertureSource({...deps,loader,source,signal});
  const staged:Awaited<ReturnType<typeof prepareJoinedApertureSource>>[]=[];
  try{
   for(const s of sources)staged.push(await stage(s));
   check(staged.every(s=>!s.entity.parent)&&support.diagnostics.analyticSurfaces===0&&app.root.children.length===roots,'companion staged published early');
   const companionV=sources.reduce((n,s)=>n+s.visual.bytes,0),companionS=sources.reduce((n,s)=>n+s.supportPin.bytes,0),stagedBudget=loader.worksetBudgetDiagnostics!;
   check(stagedBudget.visualBytes===companionV&&stagedBudget.supportBytes===companionS&&stagedBudget.reservations===4,'companion not counted in shared budget');
   const lease=await loader.stageWorkset(ids);
   try{
    check(lease.ready()&&loader.worksetBudgetDiagnostics!.reservations===8,'single owner workset not ready');
    const before=loader.worksetBudgetDiagnostics!;
    let refused=false,forgedDenied=false;try{staged[0].activateIsolatedReview({...lease,chunkIds:[ids[1]]})}catch{refused=true}
    try{staged[0].activateIsolatedReview({...lease})}catch{forgedDenied=true}
    check(refused&&forgedDenied&&!staged[0].entity.parent,'wrong or forged owner companion activated');
    for(const s of staged)s.activateIsolatedReview(lease);
    check(support.diagnostics.analyticSurfaces===8,'actual old source supports not joined');
    const duplicate=await stage(sources[0]);
    let duplicateDenied=false;try{duplicate.activateIsolatedReview(lease)}catch{duplicateDenied=true}finally{duplicate.release()}
    check(duplicateDenied&&support.diagnostics.analyticSurfaces===8&&loader.worksetBudgetDiagnostics!.reservations===8,'duplicate source rolled back existing lease');
    const cancelled=new AbortController(),pending=await stage(sources[1],cancelled.signal);cancelled.abort();
    check(!pending.entity.parent&&support.diagnostics.analyticSurfaces===8&&loader.worksetBudgetDiagnostics!.reservations===8,'cancelled companion affected live source');
    const rows=[];
    for(const s of sources){
     const path=s.worldRoute,sim=new LocalWalkSim(foot(path[0]),support);sim.setDomainId(s.domainId);
     let frames=0,metres=0,maxError=0,samples=0;
     for(let k=1;k<path.length;k++){
      const a=path[k-1],b=path[k],d=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.ceil(d/.1);
      for(let j=0;j<=n;j++){const t=j/n,p=foot(a.map((v,i)=>v+(b[i]-v)*t));check(support.query({...p,heightH:p.height+.02,maxDrop:.04,domainId:s.domainId})&&!support.bodyBlocked({...p,standH:p.height,radius:.27,bodyHeight:1.8,domainId:s.domainId}),'joined route sample not supported '+s.group);samples++}
      for(let j=0;j<Math.ceil(d/(WALK_METRES_PER_SECOND/60))+80;j++){
       const p=sim.pose,dx=b[0]-p.east,dn=b[1]-p.north,d=Math.hypot(dx,dn);if(d<.005)break;
       const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60)));const q=sim.update(1/60,{forward:dn/d*m,right:dx/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
       frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);maxError=Math.max(maxError,Math.abs(q.height-b[2]));check(q.grounded&&sim.blockedCount===0&&maxError<.07,'joined route blocked '+s.group);
      }
      check(Math.hypot(sim.pose.east-b[0],sim.pose.north-b[1])<.005,'joined endpoint missing '+s.group);
     }
     const a=path[0],b=path[1];camera.setPosition(a[0],a[2]+1.6,-a[1]);camera.lookAt(new Vec3(b[0],b[2]+1,-b[1]));await capture();const f=await capture();
     check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'joined route invisible '+s.group);
     rows.push({group:s.group,frames,metres,maxError,samples,draws:f.draws,blocked:sim.blockedCount});
    }
    check(lease.ready()&&loader.worksetBudgetDiagnostics!.visualBytes===before.visualBytes&&loader.worksetBudgetDiagnostics!.supportBytes===before.supportBytes,'resource ledger drift');
    const active={...loader.worksetBudgetDiagnostics!},live=containers.residencyDiagnostics.liveInstances;
    const empty=()=>support.size===0&&support.diagnostics.analyticSurfaces===0&&app.root.children.length===roots&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0;
    // No caller release of the companions: owner workset alone must retire all.
    lease.release();check(empty()&&staged.every(s=>!s.entity.parent),'workset release left old-side resources');staged.length=0;containers.clear();await capture();
    const source=sources[0];
    const pendingOwner=stage(source);loader.unmountChunk(source.ownerChunk);
    let pendingDenied=false;try{const late=await pendingOwner;late.release()}catch{pendingDenied=true}
    check(pendingDenied&&empty(),'late original source after owner retirement');
    for(const mode of ['exit','device','release','exit','release']){
     const companion=await stage(source),owner=await loader.stageWorkset([source.ownerChunk]);companion.activateIsolatedReview(owner);
     check(owner.ready()&&support.diagnostics.analyticSurfaces===2,'companion reentry incomplete');
     if(mode==='exit')loader.exitDomain(source.domainId);
     else if(mode==='device'){loader.cancelVisualRecovery();containers.nextGeneration()}
     else owner.release();
     check(!owner.ready()&&!companion.entity.parent&&empty(),'companion lifecycle leak '+mode);
     companion.release();owner.release();containers.clear();await capture();
    }
    check([...device.buffers].every(b=>buffers.has(b))&&[...device.textures].every(t=>textures.has(t)),'joined device resources leaked');
    return {renderer,counts:selection.counts,active,companionV,companionS,live,rows,closedDenied,contextDenied,sourceDenied,duplicateDenied,wrongOwnerDenied:refused,forgedDenied,pendingDenied,reentries:5,cancelRollback:true,budgetDenied:denied,after:0,authority:'none'};
   }finally{lease.release()}
  }finally{for(const s of staged.reverse())s.release()}
 }finally{containers.clear();app.destroy();canvas.remove()}
}
