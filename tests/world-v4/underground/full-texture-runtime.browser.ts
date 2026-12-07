/** All 94 closed candidate chunks, actual WebGL2 decode, draw and retire.
 * Batch size deliberately bounded; not a simultaneous full-world mount. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidatePartition} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
export async function runFullTextures(){
 const base='/models/world-v4/underground/runtime/';
 const {envelope,registry}=await loadCandidateRegistry({envelopeUri:base+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'});
 const partition=await loadCandidatePartition({uri:base+'c-full-closed-r2.partition-v3.json',sha256:'640e959017865171048ca155bfcb2212548cdb30f171c886e36c448472953e35'},envelope);
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('full-texture-camera');camera.addComponent('camera',{clearColor:new Color(.01,.02,.03),nearClip:.05,farClip:800,fov:75});app.root.addChild(camera);
 const light=new Entity('full-texture-light');light.addComponent('light',{type:'directional',intensity:.8,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 containers.enableVerifiedTextureSharing(envelope.resources);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,enableStaticInstancing:true});
 loader.index(registry);loader.indexPartition(partition);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 app.start();
 try{
  await capture();const baseline=await capture(),buffers=new Set(device.buffers),textures=new Set(device.textures);
  const domains=[];let supportZones=0,doorStates=0;
  check(loader.partitionDiagnostics.rooms===209&&loader.partitionDiagnostics.portals===178,'v3 physical partition incomplete');
  for(const domainId of envelope.domains){
   const chunks=registry.chunks.filter(c=>c.domainId===domainId);let mounted=0,instances=0,colliders=0,draws=0,peakGpu=0,peakTextures=0,frames=0,visibleFrames=0,incomplete=0;
   const start=performance.now();
   for(let offset=0;offset<chunks.length;offset+=6){
    const batch=chunks.slice(offset,offset+6),ids=batch.map(c=>c.chunkId);
    const lease=await loader.stageWorkset(ids);
    try{
     check(lease.ready(),'not ready '+ids.join(','));
     const selected=loader.report().chunks.filter(c=>ids.includes(c.chunkId));
     check(selected.every(c=>c.state==='mounted'),'not mounted');
     const count=selected.reduce((n,c)=>n+c.runtime.sceneEntities,0),s=selected.reduce((n,c)=>n+c.runtime.colliders+c.runtime.blockers,0);
     check(count===batch.reduce((n,c)=>n+c.instances.length,0)&&support.size===s&&containers.residencyDiagnostics.liveInstances===count,'batch count mismatch');
     mounted+=selected.length;instances+=count;colliders+=s;
     for(const r of partition.rooms.filter(r=>ids.includes(r.chunkId)&&(r.id.endsWith('/porch')||r.id.endsWith('/retained-walkway')))){
      const [east,north,height]=r.origin.map((v,i)=>v+.5*r.axes[0][i]*r.size[0]+.5*r.axes[1][i]*r.size[1]);
      const hit=support.query({domainId:r.domainId,east,north,heightH:height+.04,maxDrop:.08});
      check(hit&&Math.abs(hit.topH-height)<1e-5&&loader.getRoomsAt(r.domainId,east,north,height+.01).some(x=>x.id===r.id),'actual open-zone S/index mismatch '+r.id);supportZones++;
      if(r.id.endsWith('/porch')){
       const p=partition.portals.find(p=>p.a.roomId===r.id&&p.kind==='dynamicDoor')!;
       const blocked=support.bodyBlocked({domainId:r.domainId,east:p.point[0],north:p.point[1],standH:height,radius:.27,bodyHeight:1.8});
       check(blocked===(r.domainId!=='underground/mine'),'door state changed by v3 '+r.id);doorStates++;
      }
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
      else throw Error('empty actual chunk render '+c.chunkId);
     }
    }finally{lease.release()}
    const after=containers.decodedResidencyDiagnostics,pool=containers.textureSharingDiagnostics!;
    check(after.containers===0&&after.gpuEstimatedBytes===0&&pool.references===0&&support.size===0&&loader.instancingDiagnostics.bufferBytes===0,'batch resource leaked');
    check([...device.buffers].every(b=>buffers.has(b))&&[...device.textures].every(t=>textures.has(t)),'actual device resource leaked after batch');
   }
   domains.push({domainId,mounted,instances,colliders,draws,frames,visibleFrames,peakGpu,peakTextures,incomplete,elapsedMs:performance.now()-start});
  }
  check(supportZones===14&&doorStates===13,'v3 zone coverage incomplete');
  return {renderer,domains,supportZones,doorStates,partition:loader.partitionDiagnostics,pool:containers.textureSharingDiagnostics,after:containers.decodedResidencyDiagnostics,counts:envelope.counts};
 }finally{for(const d of envelope.domains)loader.exitDomain(d);containers.clear();app.destroy()}
}
