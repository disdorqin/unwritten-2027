import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,Quat,Texture,StandardMaterial,PIXELFORMAT_RGBA16F,FILTER_LINEAR,type RenderComponent} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidateLightmap,loadCandidateHlod} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {quatToRender} from '../../../src/shared/world-v4/coordinates';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const pin={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
const denied=async(f:()=>Promise<unknown>)=>{let ok=false;try{await f()}catch{ok=true}check(ok,'expected refusal')};
export async function runLightmap(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.4,.4,.4);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('lightmap-camera');camera.addComponent('camera',{clearColor:new Color(.01,.02,.03),nearClip:.05,farClip:100,fov:75});app.root.addChild(camera);
 const light=new Entity('lightmap-probe-light');light.addComponent('light',{type:'directional',intensity:1,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 const {registry,envelope}=await loadCandidateRegistry(pin);
 const [group]=await loadCandidateLightmap({uri:'/models/world-v4/underground/runtime/c-p01-closed.lightmap-first.json',sha256:'609f35027988e8269976564b41402876802d30eca86ead477c60e8d62f50f0e1'},envelope);
 const hlod=await loadCandidateHlod({uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json',sha256:'7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e'},envelope);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,
  worksetBudget:{visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0},maxLightmapTextureBytes:group.lightmap.decodedTextureBytes});
 loader.index(registry);app.start();
 const capture=()=>new Promise<Uint8Array>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve(pixels)});app.renderNextFrame=true});
 const frame=async()=>{await capture();return capture()};
 const compare=(a:Uint8Array,b:Uint8Array)=>{let changed=0,sum=0;for(let j=0;j<a.length;j+=4){const d=Math.max(...[0,1,2].map(k=>Math.abs(a[j+k]-b[j+k])));if(d>8)changed++;sum+=d}return {changed,mean:sum/(a.length/4),exact:a.every((v,i)=>v===b[i])}};
 const q=new Quat(...quatToRender(group.transform.rotation)),p=new Vec3(group.transform.position[0],group.transform.position[2],-group.transform.position[1]);
 const point=(x:number,y:number,z:number)=>q.transformVector(new Vec3(x,y,z)).add(p);
 camera.setPosition(point(.65,1.65,0));camera.lookAt(point(5.7,1.65,0));
 const workset=await loader.stageWorkset([group.chunkId]);
 const sourceS=support.size,sourceV=containers.residencyDiagnostics.liveInstances,baseBytes=loader.worksetBudgetDiagnostics!.visualBytes;
 const base=await frame();let parent:Entity|undefined;
 const warm=async(root:Entity,signal:AbortSignal)=>{parent=root;root.enabled=true;await frame();root.enabled=false;signal.throwIfAborted();return true};
 try{
  await denied(()=>loader.prepareLightmapGroup(group,false,warm));
  await denied(()=>loader.prepareHlodGroup(group,warm));
  await denied(()=>loader.prepareLightmapGroup({...group,lightmap:{...group.lightmap,context:group.lightmap.context.slice(1)}},true,warm));
  await denied(()=>loader.prepareLightmapGroup({...group,lightmap:{...group.lightmap,sha256:'0'.repeat(64)}},true,warm));
  check(loader.lightmapDecodedTextureBytes===0&&support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===baseBytes,'failed lightmap staged state leaked');
  const aborter=new AbortController();
  await denied(()=>loader.prepareLightmapGroup(group,true,async()=>{aborter.abort();return true},aborter.signal));
  check(loader.lightmapDecodedTextureBytes===0&&support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV&&loader.worksetBudgetDiagnostics!.visualBytes===baseBytes,'cancelled lightmap staged state leaked');
  const lease=await loader.prepareLightmapGroup(group,true,warm);
  check(!lease.active&&loader.lightmapDecodedTextureBytes===2097152,'lightmap stage state mismatch');
  check(loader.worksetBudgetDiagnostics!.visualBytes===baseBytes+group.bytes+group.lightmap.bytes,'encoded lightmap budget mismatch');
  const parentMaterials=(parent!.findComponents('render') as RenderComponent[]).flatMap(r=>r.meshInstances??[]).map(m=>m.material as StandardMaterial);
  const maps=new Set(parentMaterials.map(m=>m.lightMap));check(maps.size===1,'lightmap texture not shared within replacement');
  const texture=[...maps][0]!;
  check(texture.format===PIXELFORMAT_RGBA16F&&texture.width===512&&texture.height===512&&texture.gpuSize===2097152,'actual lightmap texture allocation');
  check(parentMaterials.every(m=>m.lightMapUv===1&&!m.useLighting&&!m.useSkybox),'lightmap material double lighting risk');
  const overlapping=hlod.groups.find(g=>g.members.some(m=>m.instanceId===group.members[0].instanceId))!;
  check(overlapping,'expected overlapping HLOD');await denied(()=>loader.prepareHlodGroup(overlapping,warm));
  check(lease.activate(true)&&lease.active,'lightmap activation failed');
  const baked=await frame(),difference=compare(base,baked);check(difference.changed>100,'lightmap had no visible effect');
  // Isolate only the source replacement in this diagnostic draw; other
  // props remain dynamically lit in the real workset.
  const other=loader.getSlot(group.chunkId)!.mounted!.roots.filter(r=>r.name!==group.members[0].instanceId);
  for(const r of other)r.enabled=false;
  const bakedOnly=await frame();light.light!.intensity=0;app.scene.ambientLight=new Color(0,0,0);
  const noDirect=await frame(),lightingDelta=compare(bakedOnly,noDirect);
  check(lightingDelta.exact,'baked shell received runtime light contribution');
  // Native lightMap sampler proof: only replace this candidate's atlas
  // with zero irradiance; all shader, V geometry and camera remain fixed.
  const black=new Texture(device,{width:1,height:1,format:PIXELFORMAT_RGBA16F,mipmaps:false,minFilter:FILTER_LINEAR,magFilter:FILTER_LINEAR});
  (black.lock() as Uint16Array).set([0,0,0,0x3c00]);black.unlock();
  let samplerDelta;
  try{
   for(const m of parentMaterials){m.lightMap=black;m.update()}
   samplerDelta=compare(noDirect,await frame());check(samplerDelta.changed>100,'native lightMap sampler did not affect pixels');
  }finally{for(const m of parentMaterials){m.lightMap=texture;m.update()}black.destroy()}
  light.light!.intensity=1;app.scene.ambientLight=new Color(.4,.4,.4);for(const r of other)r.enabled=true;
  check(!lease.activate(false)&&!lease.active,'lighting policy did not restore source');
  const restored=compare(base,await frame());check(restored.exact,'lightmap fallback pixels changed');
  check(support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV+1,'lightmap altered S/semantic V');
  lease.activate(true);lease.release();check(loader.lightmapDecodedTextureBytes===0&&support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV,'lightmap release leaked');
  check(compare(base,await frame()).exact,'release did not restore original source');
  const again=await loader.prepareLightmapGroup(group,true,warm);again.activate(true);
  workset.release();containers.clear();
  check(support.size===0&&loader.lightmapDecodedTextureBytes===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0,'lightmap exit leaked');
  const limited=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,
    maxLightmapTextureBytes:group.lightmap.decodedTextureBytes-1});
  limited.index(registry);const smallWorkset=await limited.stageWorkset([group.chunkId]);
  try{
   await denied(()=>limited.prepareLightmapGroup(group,true,warm));
   check(limited.lightmapDecodedTextureBytes===0&&support.size===sourceS&&containers.residencyDiagnostics.liveInstances===sourceV,'decoded budget refusal damaged original');
  }finally{smallWorkset.release();containers.clear()}
  check(support.size===0&&containers.residencyDiagnostics.liveInstances===0,'low budget exit leaked');
  return {renderer,sourceS,sourceV,encodedBytes:group.bytes+group.lightmap.bytes,textureBytes:group.lightmap.decodedTextureBytes,difference,lightingDelta,samplerDelta,restored,budgetDenied:true,cancelled:true,after:loader.lightmapDecodedTextureBytes};
 }finally{workset.release();containers.clear();app.destroy()}
}
