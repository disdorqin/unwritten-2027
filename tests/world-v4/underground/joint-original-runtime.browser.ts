/** All reviewed original and new candidate resources share one real loader.
 * This is a residency/physical seam acceptance, not a server transfer grant. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {loadOriginalTownOffice} from '../../../src/client/engine/world/original-town-office';
import {loadOriginalR30Corridors} from '../../../src/client/engine/world/original-r30-corridors';
import {loadJoinedUndergroundSelection,prepareJoinedApertureSource} from '../../../src/client/engine/world/joined-underground-selection';
import {loadJoinedUndergroundPartition} from '../../../src/client/engine/world/joined-underground-partition';
import {DomainLoader,type CompiledRegistry,type PreparedWorkset} from '../../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import type {VerifiedVisualPin} from '../../../src/client/engine/assets/verified-texture-pool';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {createLegacyTownTerrainSupportFactory,LEGACY_TOWN_TERRAIN_SOURCES} from '../../../src/client/engine/physics/legacy-town-terrain';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {r30LinkPoint} from '../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
const foot=(p:readonly number[])=>({east:p[0],north:p[1],height:p[2]});
type Foot={east:number;north:number;height:number;domainId:string};
export async function runJointOriginalRuntime(town:CompiledRegistry,townPins:VerifiedVisualPin[]){
 const [office,corridors,selection]=await Promise.all([loadOriginalTownOffice(),loadOriginalR30Corridors(),loadJoinedUndergroundSelection(['mine','river','city','palace'])]);
 const partition=await loadJoinedUndergroundPartition(selection);
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('joint-runtime-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:150,fov:75});app.root.addChild(camera);
 const light=new Entity('joint-runtime-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 containers.enableVerifiedTextureSharing([...townPins,...office.envelope.resources,...corridors.envelope.resources,...selection.resources]);
 const dependencies=new Map([...office.visualDependencies,...corridors.visualDependencies,...selection.visualDependencies]);
 const controller=new AbortController();
 let corruptUri:string|undefined;
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models/legacy-fixture',visualDependencies:dependencies,yieldFrame:async()=>{},maxInstancesPerFrame:32,worksetBudget:{visualBytes:96*1024*1024,supportBytes:32*1024*1024,predictedBytes:0,predictedChunks:0},fetchSidecarBytes:async(uri,base,signal)=>{
  const url=uri.startsWith('/')?uri:(base??'/models/legacy-fixture').replace(/\/$/,'')+'/'+uri;
  const response=await fetch(url,{signal});if(!response.ok)throw Error('joint S HTTP '+response.status);
  const bytes=await response.arrayBuffer();if(uri.split('?')[0]===corruptUri)new Uint8Array(bytes)[0]^=1;return bytes;
 }});
 for(const r of [town,office.registry,corridors.registry,selection.registry])loader.index(r);
 loader.indexPartition(partition);
 const snapshot=()=>({v:containers.residencyDiagnostics.liveInstances,s:support.size,analytic:support.diagnostics.analyticSurfaces,budget:{...loader.worksetBudgetDiagnostics!}});
 const sameResidency=(a:ReturnType<typeof snapshot>,b:ReturnType<typeof snapshot>)=>a.v===b.v&&a.s===b.s&&a.analytic===b.analytic&&a.budget.visualBytes===b.budget.visualBytes&&a.budget.supportBytes===b.budget.supportBytes&&a.budget.reservations===b.budget.reservations;
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 const leases:PreparedWorkset[]=[],terrainLeases:(()=>void)[]=[],companions:Awaited<ReturnType<typeof prepareJoinedApertureSource>>[]=[];
 const stage=async(ids:readonly string[],signal=controller.signal)=>{const l=await loader.stageWorkset(ids,signal);check(l.ready(),'joint owner not ready');leases.push(l);return l};
 const walkable=(p:Foot)=>{const hit=support.query({...p,heightH:p.height+.04,maxDrop:.08});return !!hit&&!support.bodyBlocked({...p,standH:p.height,radius:.27,bodyHeight:1.8})};
 app.start();
 try{
  const blank=(await capture()).pixels,roots=app.root.children.length,buffers=new Set(device.buffers),textures=new Set(device.textures);
  const townLease=await stage(town.chunks.map(c=>c.chunkId));
  const make=createLegacyTownTerrainSupportFactory(),sourceIds=new Set<string>(LEGACY_TOWN_TERRAIN_SOURCES);
  for(const ch of town.chunks){const ids=(ch.assetIds??[]).filter(id=>sourceIds.has(id));if(ids.length)terrainLeases.push(support.registerSurface(make({chunkId:ch.chunkId,bounds:{west:ch.bounds.min[0],east:ch.bounds.max[0],south:ch.bounds.min[1],north:ch.bounds.max[1],bottomH:ch.bounds.min[2],topH:ch.bounds.max[2]},sourceCanonicalIds:ids})))}
  const base=snapshot(),officeLease=await stage(office.envelope.chunkIds),townOffice=snapshot();
  const ring:Foot={east:195.9,north:225,height:12.36,domainId:'town'},cellar={...office.envelope.cellar.stand,domainId:'town'};
  check(officeLease.query(ring)&&walkable(cellar)&&base.v===18&&base.s===36341,'joint town office support');
  const first=corridors.links[0],second=corridors.links[1];
  // Fail real S integrity before any new owner can be certified.
  corruptUri=first.support.uri;let badDenied=false;
  try{await stage([first.chunkId])}catch{badDenied=true}
  corruptUri=undefined;check(badDenied&&sameResidency(snapshot(),townOffice)&&townLease.ready()&&officeLease.query(ring),'bad target damaged source '+JSON.stringify({badDenied,before:townOffice,after:snapshot(),town:townLease.ready(),office:officeLease.query(ring)}));
  const firstLease=await stage([first.chunkId]),secondLease=await stage([second.chunkId]),corridorBaseline=snapshot();
  for(const r of corridors.links)for(const t of [0,1,r.parameters.length/2,r.parameters.length-1,r.parameters.length]){
   const p={...r30LinkPoint(r.parameters,t)!,domainId:r.domainId};check(walkable(p),'joint corridor foot '+r.id);
  }
  for(const source of selection.oldSources)companions.push(await prepareJoinedApertureSource({source,app,loader,containers,support,signal:controller.signal}));
  check(companions.every(c=>!c.entity.parent),'companion published before owner');
  const apertureLease=await stage(selection.oldSources.map(s=>s.ownerChunk));
  for(const c of companions)c.activateIsolatedReview(apertureLease);
  const peak=snapshot(),expectedReservations=base.budget.reservations+1+2+8;
  check(peak.budget.reservations===expectedReservations&&peak.analytic===corridorBaseline.analytic+8,'joint common ledger count');
  const views:number[]=[];
  const view=async(p:Foot,to:{east:number;north:number;height:number})=>{
   check(walkable(p),'joint view foot '+p.domainId);
   camera.setPosition(p.east,p.height+1.55,-p.north);camera.lookAt(new Vec3(to.east,to.height+1.3,-to.north));
   await capture();const f=await capture();check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'joint invisible '+p.domainId);views.push(f.draws);
  };
  await view(ring,{east:ring.east+1,north:ring.north,height:ring.height});await view(cellar,{east:cellar.east+1,north:cellar.north,height:cellar.height});
  for(const r of corridors.links){const t=r.parameters.length/2;await view({...r30LinkPoint(r.parameters,t)!,domainId:r.domainId},r30LinkPoint(r.parameters,t+2)!)}
  for(const s of selection.oldSources){await view({...foot(s.worldRoute[0]),domainId:s.domainId},foot(s.worldRoute[1]));check(walkable({...foot(s.oldSafeFoot),domainId:s.domainId}),'old scoped safe foot '+s.group)}
  // Report actual receiving-side evidence at old R30 endpoints. No made-up
  // room or automatic server transfer: not-ready is a hold, not a pass.
  const domains={minus140:'underground/mine-2',minus165:'underground/warrior-city',minus190:'underground/palace'};
  const receivingFeet=corridors.links.flatMap(r=>[{link:r.id,side:'start',domainId:domains[r.parameters.from],...r.parameters.start},{link:r.id,side:'end',domainId:domains[r.parameters.to],...r.parameters.end}]).map(p=>({...p,supported:walkable(p)}));
  check(!officeLease.query({...ring,domainId:first.domainId})&&!firstLease.query(ring)&&!secondLease.query(cellar),'foreign domain support accepted');
  apertureLease.release();check(sameResidency(snapshot(),corridorBaseline)&&companions.every(c=>!c.entity.parent)&&officeLease.query(ring),'aperture retirement disturbed unrelated owners');
  firstLease.release();check(secondLease.ready()&&officeLease.query(ring)&&walkable({...r30LinkPoint(second.parameters,second.parameters.length/2)!,domainId:second.domainId}),'transit exit disturbed unrelated owners');
  secondLease.release();check(sameResidency(snapshot(),townOffice),'transit residency not restored');
  // Abort a genuinely prepared target and confirm source survives; no server.
  const cancel=new AbortController(),target=await stage([first.chunkId],cancel.signal);
  cancel.abort();check(!target.ready()&&sameResidency(snapshot(),townOffice)&&officeLease.query(ring),'cancel failed to restore source');
  officeLease.release();check(sameResidency(snapshot(),base)&&townLease.ready(),'office exit disturbed town');
  for(const release of terrainLeases)release();townLease.release();containers.clear();await capture();
  const after=snapshot(),extra=[...device.buffers].filter(b=>!buffers.has(b)),extraTextures=[...device.textures].filter(t=>!textures.has(t)).length;
  // PC 2.24.3 lazily owns one view UBO per view format, independent of assets.
  const nativeRenderer=app.renderer as unknown as {_passViewUniformBuffers?:{uniformBuffer:unknown}[];_viewUniformFormats?:Map<unknown,object>[];_viewUniformBuffers?:WeakMap<object,{uniformBuffer:unknown}[]>};
  const rendererViews=[...(nativeRenderer._passViewUniformBuffers??[]),...(nativeRenderer._viewUniformFormats??[]).flatMap(m=>[...m.values()].flatMap(f=>nativeRenderer._viewUniformBuffers?.get(f)??[]))];
  const viewBuffers=new Set(rendererViews.map(v=>v.uniformBuffer));
  const retainedViewBuffers=extra.filter(b=>viewBuffers.has(b));
  const parserDefaults=(app.loader.getHandler('container')?.parsers??[]).map(p=>(p as unknown as {_defaultMaterial?:{uniformBuffer:unknown}})._defaultMaterial?.uniformBuffer);
  const retainedParserBuffers=extra.filter(b=>parserDefaults.includes(b));
  const extraBuffers=extra.length-retainedViewBuffers.length-retainedParserBuffers.length;
  check(retainedParserBuffers.length<=1,'unexpected parser default cache growth');
  check(retainedViewBuffers.length<=1,'unexpected view-cache growth');
  const stable=new Set(device.buffers);const again=await stage([first.chunkId]);await view({...r30LinkPoint(first.parameters,first.parameters.length/2)!,domainId:first.domainId},r30LinkPoint(first.parameters,first.parameters.length/2+2)!);again.release();containers.clear();await capture();
  check([...device.buffers].every(b=>stable.has(b))&&sameResidency(snapshot(),after),'repeat cycle grew resource cache');
  views.pop();
  check(after.v===0&&after.s===0&&after.analytic===0&&after.budget.reservations===0&&after.budget.visualBytes===0&&after.budget.supportBytes===0&&app.root.children.length===roots&&extraBuffers===0&&extraTextures===0,'joint final residual '+JSON.stringify({after,extraBuffers,extraTextures,rootsBefore:roots,rootsAfter:app.root.children.length,buffers:[...device.buffers].filter(b=>!buffers.has(b)).map(b=>({name:b.constructor.name,keys:Object.keys(b),format:(b as unknown as {format?:{uniforms?:{name:string}[]}}).format?.uniforms?.map(u=>u.name)})),receivingFeet}));
  return {renderer,indexed:town.chunks.length+office.registry.chunks.length+corridors.registry.chunks.length+selection.registry.chunks.length,rooms:partition.rooms.length,portals:partition.portals.length,base,peak,views,receivingFeet,badDenied,cancelRollback:true,foreignDomainDenied:true,after,extraBuffers,extraTextures,retainedViewBuffers:retainedViewBuffers.length,retainedParserBuffers:retainedParserBuffers.length,authority:'none'};
 }finally{controller.abort();for(const l of leases.reverse())l.release();for(const c of companions.reverse())c.release();for(const release of terrainLeases)release();containers.clear();app.destroy();canvas.remove()}
}
