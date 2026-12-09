/** All 94 closed candidate chunks, actual WebGL2 decode, draw and retire.
 * Batch size deliberately bounded; not a simultaneous full-world mount. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidatePartition,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
import {loadJoinedUndergroundSelection} from '../../../src/client/engine/world/joined-underground-selection';
import {loadJoinedUndergroundPartition} from '../../../src/client/engine/world/joined-underground-partition';
export async function runFullTextures(open=false,hardware=false){
 const base='/models/world-v4/underground/runtime/';
 const closed=await loadCandidateRegistry({envelopeUri:base+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'});
 const joined=open?await loadJoinedUndergroundSelection(['mine','river','city','palace']):undefined;
 const {envelope}=closed,registry=joined?.registry??closed.registry;
 const partition=joined?await loadJoinedUndergroundPartition(joined):await loadCandidatePartition({uri:base+'c-full-closed-r2.partition-v3.json',sha256:'640e959017865171048ca155bfcb2212548cdb30f171c886e36c448472953e35'},envelope);
 const visualDependencies=joined?.visualDependencies??await loadCandidateVisualDependencies({uri:base+'c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},envelope);
 check(open?visualDependencies.size>899:visualDependencies.size===899,'full dependency index incomplete');
 const canvas=document.createElement('canvas');canvas.width=hardware?1920:256;canvas.height=hardware?1080:144;if(hardware){canvas.style.cssText='width:1920px;height:1080px;display:block';document.body.style.margin='0'}document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false,powerPreference:hardware?'high-performance':'default'});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 if(hardware)check(/NVIDIA.*RTX 4060/i.test(renderer)&&!/SwiftShader/i.test(renderer)&&gl.drawingBufferWidth===1920&&gl.drawingBufferHeight===1080,'incorrect hardware render target');
 const camera=new Entity('full-texture-camera');camera.addComponent('camera',{clearColor:new Color(.01,.02,.03),nearClip:.05,farClip:800,fov:75});app.root.addChild(camera);
 const light=new Entity('full-texture-light');light.addComponent('light',{type:'directional',intensity:.8,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 containers.enableVerifiedTextureSharing(joined?.resources??envelope.resources);
 const limits={visualBytes:(open?32:8)*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0};
 const common={app,support,containers,assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:true,visualDependencies};
 const loader=new DomainLoader({...common,planner:new ChunkStreamPlanner(),worksetBudget:limits});
 const expectedPins=(ids:string[])=>{
  const pins=new Map<string,{uri:string;bytes:number}>();
  for(const c of registry.chunks.filter(c=>ids.includes(c.chunkId)))for(const inst of c.instances){
   const a=registry.sharedAssets![inst.assetId],lod=a.visual.lods.find(l=>l.level===0)!;
   for(const p of visualDependencies.get(lod.uri)!)pins.set(p.uri,p);
  }
  const all=[...pins.values()];
  return {bytes:all.reduce((n,p)=>n+p.bytes,0),glbBytes:all.filter(p=>p.uri.endsWith('.glb')).reduce((n,p)=>n+p.bytes,0),imageBytes:all.filter(p=>p.uri.endsWith('.png')).reduce((n,p)=>n+p.bytes,0)};
 };
 loader.index(registry);if(partition)loader.indexPartition(partition);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  await capture();const baseline=await capture(),buffers=new Set(device.buffers),textures=new Set(device.textures);
  const domains=[];let supportZones=0,doorStates=0,connectorZones=0,peakEncoded=0,peakImageBytes=0;
  // A primary-only budget must refuse before any actual GLB/PNG fetch.
  const mine='uw.c.connected.mine-m1',minePins=expectedPins([mine]);
  check(minePins.imageBytes>0,'mine fixture has no external texture bytes');
  const strict=new DomainLoader({...common,planner:new ChunkStreamPlanner(),worksetBudget:{...limits,visualBytes:minePins.glbBytes}});
  strict.index(registry);let dependencyDenied=false;
  try{const lease=await strict.stageWorkset([mine]);lease.release()}catch{dependencyDenied=true}
  check(dependencyDenied&&containers.loadedCount===0&&containers.textureSharingDiagnostics!.verifiedResources===0&&support.size===0&&strict.worksetBudgetDiagnostics!.reservations===0,'primary-only budget admitted textured GLB');
  check(loader.partitionDiagnostics.rooms===(open?219:209)&&loader.partitionDiagnostics.portals===(open?188:178),'selection-specific partition incomplete');
  for(const domainId of envelope.domains){
   const chunks=registry.chunks.filter(c=>c.domainId===domainId);let mounted=0,instances=0,colliders=0,draws=0,peakGpu=0,peakTextures=0,frames=0,visibleFrames=0,incomplete=0;
   const start=performance.now();
   for(let offset=0;offset<chunks.length;offset+=6){
    const batch=chunks.slice(offset,offset+6),ids=batch.map(c=>c.chunkId);
    const lease=await loader.stageWorkset(ids);
    try{
     check(lease.ready(),'not ready '+ids.join(','));
     const expected=expectedPins(ids),budget=loader.worksetBudgetDiagnostics!;
     check(budget.visualBytes===expected.bytes,'exact dependency budget differs '+JSON.stringify({ids,expected,budget}));
     peakEncoded=Math.max(peakEncoded,budget.visualBytes);peakImageBytes=Math.max(peakImageBytes,expected.imageBytes);
     const selected=loader.report().chunks.filter(c=>ids.includes(c.chunkId));
     check(selected.every(c=>c.state==='mounted'),'not mounted');
     const count=selected.reduce((n,c)=>n+c.runtime.sceneEntities,0),s=selected.reduce((n,c)=>n+c.runtime.colliders+c.runtime.blockers,0);
     check(count===batch.reduce((n,c)=>n+c.instances.length,0)&&support.size===s&&containers.residencyDiagnostics.liveInstances===count,'batch count mismatch');
     mounted+=selected.length;instances+=count;colliders+=s;
     for(const r of (partition?.rooms??[]).filter(r=>ids.includes(r.chunkId)&&(r.id.endsWith('/porch')||r.id.endsWith('/retained-walkway')))){
      const [east,north,height]=r.origin.map((v,i)=>v+.5*r.axes[0][i]*r.size[0]+.5*r.axes[1][i]*r.size[1]);
      const hit=support.query({domainId:r.domainId,east,north,heightH:height+.04,maxDrop:.08});
      check(hit&&Math.abs(hit.topH-height)<1e-5&&loader.getRoomsAt(r.domainId,east,north,height+.01).some(x=>x.id===r.id),'actual open-zone S/index mismatch '+r.id);supportZones++;
      if(r.id.endsWith('/porch')){
       const p=partition!.portals.find(p=>p.a.roomId===r.id&&p.kind==='dynamicDoor')!;
       const blocked=support.bodyBlocked({domainId:r.domainId,east:p.point[0],north:p.point[1],standH:height,radius:.27,bodyHeight:1.8});
       check(blocked===(r.domainId!=='underground/mine'),'door state changed by v3 '+r.id);doorStates++;
      }
     }
     for(const r of partition.rooms.slice(209).filter(r=>ids.includes(r.chunkId))){
      const [east,north,height]=r.origin.map((v,i)=>v+.5*r.axes[0][i]*r.size[0]+.5*r.axes[1][i]*r.size[1]);
      const q={east,north,domainId:r.domainId,heightH:height+.02,maxDrop:.04};
      check(support.query(q)&&!support.bodyBlocked({...q,standH:height,radius:.27,bodyHeight:1.8})&&loader.getRoomsAt(r.domainId,east,north,height+.1).some(x=>x.id===r.id),'joined connector S/index mismatch '+r.id);connectorZones++;
     }
     const residency=containers.decodedResidencyDiagnostics,pool=containers.textureSharingDiagnostics!;
     peakGpu=Math.max(peakGpu,residency.gpuEstimatedBytes);peakTextures=Math.max(peakTextures,residency.textures);incomplete+=residency.incompleteContainers;
     check(pool.references>=pool.textures&&pool.textures<=residency.textures,'inconsistent pool ownership');
     // View each actual mounted chunk using its own render mesh AABB, not
     // a synthetic stand-in. Top/oblique view, no claim of player-route parity.
     for(const c of batch){
      const roots=loader.getSlot(c.chunkId)!.mounted!.roots;
      const meshes=roots.flatMap(r=>(r.findComponents('render') as RenderComponent[]).flatMap(x=>x.meshInstances??[]));
      check(meshes.length,'no actual render mesh');
      const bounds=meshes[0].aabb.clone();for(const m of meshes.slice(1))bounds.add(m.aabb);
      const center=bounds.center.clone(),span=Math.max(3,Math.min(130,bounds.halfExtents.length()));
      camera.setPosition(center.clone().add(new Vec3(span*.8,span*1.2,span*.8)));camera.lookAt(center);
      await capture();const f=await capture();frames++;draws+=f.draws;
      const changed=f.pixels.some((v,i)=>v!==baseline.pixels[i]);
      if(changed&&f.draws>0)visibleFrames++;
      else throw Error('empty actual chunk render '+c.chunkId+' '+JSON.stringify({draws:f.draws,changed,glError:gl.getError(),pixel:[...f.pixels.slice(0,4)],baseline:[...baseline.pixels.slice(0,4)],size:[gl.drawingBufferWidth,gl.drawingBufferHeight]}));
     }
    }finally{lease.release()}
    const after=containers.decodedResidencyDiagnostics,pool=containers.textureSharingDiagnostics!;
    check(after.containers===0&&after.gpuEstimatedBytes===0&&pool.references===0&&support.size===0&&loader.instancingDiagnostics.bufferBytes===0&&loader.worksetBudgetDiagnostics!.reservations===0&&loader.worksetBudgetDiagnostics!.visualBytes===0,'batch resource leaked');
    check([...device.buffers].every(b=>buffers.has(b))&&[...device.textures].every(t=>textures.has(t)),'actual device resource leaked after batch');
   }
   domains.push({domainId,mounted,instances,colliders,draws,frames,visibleFrames,peakGpu,peakTextures,incomplete,elapsedMs:performance.now()-start});
  }
  check(supportZones===14&&doorStates===13&&connectorZones===(open?10:0),'selection zone coverage incomplete');
  return {renderer,resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],domains,supportZones,doorStates,connectorZones,dependencyDenied,minePins,peakEncoded,peakImageBytes,partition:loader.partitionDiagnostics,pool:containers.textureSharingDiagnostics,after:containers.decodedResidencyDiagnostics,counts:joined?.counts??envelope.counts,selection:open?'four-open-review':'closed'};
 }finally{for(const d of envelope.domains)loader.exitDomain(d);containers.clear();app.destroy()}
}
