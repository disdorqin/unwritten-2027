/** Actual original office V/S, same loader and walk sim as the candidate game.
 * Old terrain carve is separately supplied by the existing town host. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {loadOriginalTownOffice} from '../../../src/client/engine/world/original-town-office';
import {DomainLoader,type CompiledRegistry} from '../../../src/client/engine/world/domain-loader';
import type {VerifiedVisualPin} from '../../../src/client/engine/assets/verified-texture-pool';
import {createLegacyTownTerrainSupportFactory,LEGACY_TOWN_TERRAIN_SOURCES} from '../../../src/client/engine/physics/legacy-town-terrain';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../../src/client/engine/player/walk-sim';
import {townOfficeCellar as c,cellarToWorld as world} from '../../../src/shared/town-office-cellar';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
export async function runOriginalTownOffice(base?:CompiledRegistry,basePins:VerifiedVisualPin[]=[]){
 const {envelope,registry,visualDependencies}=await loadOriginalTownOffice();
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('office-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:60,fov:75});app.root.addChild(camera);
 const light=new Entity('office-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);containers.enableVerifiedTextureSharing([...envelope.resources,...basePins]);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:base?'/models/legacy-fixture':'/models',visualDependencies,yieldFrame:async()=>{},maxInstancesPerFrame:16,worksetBudget:{visualBytes:64*1024*1024,supportBytes:32*1024*1024,predictedBytes:0,predictedChunks:0}});loader.index(registry);if(base)loader.index(base);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  const blank=(await capture()).pixels,roots=app.root.children.length,buffers=new Set(device.buffers),textures=new Set(device.textures);
  const baseLease=base?await loader.stageWorkset(base.chunks.map(c=>c.chunkId)):undefined,terrainLeases:(()=>void)[]=[];
  if(base){check(baseLease?.ready(),'base town not ready');const make=createLegacyTownTerrainSupportFactory(),sourceIds=new Set<string>(LEGACY_TOWN_TERRAIN_SOURCES);
   for(const ch of base.chunks){const ids=(ch.assetIds??ch.assets?.map(a=>a.assetId)??[]).filter(id=>sourceIds.has(id));if(ids.length)terrainLeases.push(support.registerSurface(make({chunkId:ch.chunkId,bounds:{west:ch.bounds.min[0],east:ch.bounds.max[0],south:ch.bounds.min[1],north:ch.bounds.max[1],bottomH:ch.bounds.min[2],topH:ch.bounds.max[2]},sourceCanonicalIds:ids})))}
  }
  const baseS=support.size,baseV=containers.residencyDiagnostics.liveInstances,baseBudget=loader.worksetBudgetDiagnostics!;
  const lease=await loader.stageWorkset(envelope.chunkIds);
  try{
   check(lease.ready()&&support.size===baseS+127&&containers.residencyDiagnostics.liveInstances===baseV+1,'office resource counts');
   const root=loader.getSlot(envelope.chunkIds[0])!.mounted!.roots[0],mis=(root.findComponents('render') as RenderComponent[]).flatMap(c=>c.meshInstances??[]);
   const counts=envelope.batches.map(b=>{const mi=mis.find(m=>m.node.name===b.name);check(mi&&mi.instancingCount===b.count,'decoded office batch '+b.name);return b.count});
   check(counts.reduce((s,n)=>s+n,0)+2===envelope.originalInstances,'office source placements');
   const floorAt=(p:{east:number;north:number;height:number})=>support.query({...p,domainId:'town',heightH:p.height+.02,maxDrop:.04});
   for(const p of [envelope.cellar.guide,envelope.cellar.stand,...envelope.cellar.steps]){const hit=floorAt(p);check(hit&&Math.abs(hit.topH-p.height)<1e-7,'exact office floor '+JSON.stringify(p))}
   const ring={east:195.9,north:225,height:12.36};
   check(floorAt(ring),'original ring foot unsupported');
   for(const p of [envelope.cellar.guide,envelope.cellar.stand,ring])check(!support.bodyBlocked({...p,domainId:'town',radius:.27,standH:p.height,bodyHeight:1.8}),'original activity foot blocked '+JSON.stringify(p));
   check(support.bodyBlocked({east:193.4,north:232.4,standH:12.36,radius:.27,bodyHeight:1.8,domainId:'town'}),'partition not solid');
   check(!lease.query({...ring,domainId:'underground/mine'}),'wrong domain supported');
   const cellarPath=[c.guide,{x:6.3,y:.36,z:-6.8},{x:c.stair.x,y:.36,z:-6.8},{x:c.stair.x,y:-3,z:-1.9},{x:6.25,y:-3,z:-1.9},{x:6.25,y:-3,z:-5.3},c.stand].map(world);
   const exteriorH=base?support.query({east:190,north:217.5,heightH:13,maxDrop:2,domainId:'town'})?.topH:undefined;
   if(base)check(exteriorH!==undefined,'real exterior terrain absent');
   const approach=base?[{east:190,north:217.5,height:exteriorH!},{east:190,north:220,height:12.36},{east:190,north:222.8,height:12.36},{east:192.35,north:222.8,height:12.36},{east:192.35,north:225,height:12.36},ring,{east:195.9,north:230,height:12.36},cellarPath[0]]:[cellarPath[0]];
   const sim=new LocalWalkSim(approach[0],support);sim.setDomainId('town');let frames=0,metres=0;const heights=new Set<number>();const views:number[]=[];
   const show=async(p:{east:number;north:number;height:number},direction:number)=>{camera.setPosition(p.east,p.height+1.55,-p.north);camera.lookAt(new Vec3(p.east+direction,p.height+1.5,-p.north-(direction===0?2:0))); await capture();const f=await capture();check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'office view absent');views.push(f.draws)};
   for(const path of [approach,cellarPath,[...cellarPath].reverse(),[...approach].reverse()]){
    for(const target of path.slice(1)){
     for(let i=0;i<600;i++){
      const p=sim.pose,dx=target.east-p.east,dn=target.north-p.north,d=Math.hypot(dx,dn);if(d<.005)break;
      const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{right:dx/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);heights.add(Number(q.height.toFixed(2)));check(q.grounded&&sim.blockedCount===0,'office stair blocked '+JSON.stringify({p,q,target,next:{east:p.east+dx/d*m*WALK_METRES_PER_SECOND/60,north:p.north+dn/d*m*WALK_METRES_PER_SECOND/60},hits:support.bodyBlockingColliders({east:p.east+dx/d*m*WALK_METRES_PER_SECOND/60,north:p.north+dn/d*m*WALK_METRES_PER_SECOND/60,radius:.27,standH:p.height,domainId:'town'}),near:support.queryWalkableContact({east:p.east+dx/d*m*WALK_METRES_PER_SECOND/60,north:p.north+dn/d*m*WALK_METRES_PER_SECOND/60,radius:.27,heightH:p.height+.43,maxDrop:.89,domainId:'town'})}));
     }
     check(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.005&&Math.abs(sim.pose.height-target.height)<.43,'office endpoint '+JSON.stringify({pose:sim.pose,target}));
    }
    check(Math.abs(sim.pose.height-path.at(-1)!.height)<.01,'office final floor mismatch');
    if(path.length>1)await show(sim.pose,-1);
   }
   await show(ring,1);await show({east:190,north:219,height:12.36},0);
   const budget=loader.worksetBudgetDiagnostics!;
   check(budget.visualBytes===baseBudget.visualBytes+124900&&budget.supportBytes===baseBudget.supportBytes+9512,'office exact resource budget');
   lease.release();
   check(support.size===baseS&&containers.residencyDiagnostics.liveInstances===baseV&&loader.worksetBudgetDiagnostics!.reservations===baseBudget.reservations,'office retirement disturbed old town');
   for(const release of terrainLeases)release();baseLease?.release();containers.clear();await capture();
   check(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&loader.worksetBudgetDiagnostics!.reservations===0&&app.root.children.length===roots,'office retirement leaked');
   const extraBuffers=[...device.buffers].filter(b=>!buffers.has(b)),extraTextures=[...device.textures].filter(t=>!textures.has(t));
   check(extraTextures.length===0&&extraBuffers.length<=(base?1:0),'office GPU residual');
   return {renderer,baseV,baseS,baseBudget,extraBuffers:extraBuffers.length,placements:envelope.originalInstances,batches:counts.length,floors:envelope.floors,blockers:envelope.blockers,frames,metres,heights:[...heights].sort((a,b)=>a-b),views,blocked:sim.blockedCount,after:0,authority:'none'};
  }finally{lease.release();for(const release of terrainLeases)release();baseLease?.release();containers.clear()}
 }finally{app.destroy();canvas.remove()}
}
