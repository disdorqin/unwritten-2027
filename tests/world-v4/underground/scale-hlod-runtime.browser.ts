/** Real render gate for existing R2/R3 static groups. No source mutation. */
import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent,type BoundingBox} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidateHlod,loadCandidateVisualDependencies} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import type {HlodLease,HlodGroup} from '../../../src/client/engine/rendering/static-hlod';
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const base='/models/world-v4/underground/runtime/';
export async function runScaleHlod(start:number,end:number,legacy=false){
 const {registry,envelope}=await loadCandidateRegistry({envelopeUri:base+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'});
 const dependencies=await loadCandidateVisualDependencies({uri:base+'c-full-closed-r2.visual-dependencies.json',sha256:'6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91'},envelope);
 const manifest=await loadCandidateHlod(legacy?{uri:base+'c-full-closed-r2.legacy-hlod-review.json',sha256:'b62d4275c30d0cfe42b6d1ebbb54f7b27843c65107bb9bf179142c41134b6edb'}:{uri:base+'c-full-closed-r2.scale-hlod-review.json',sha256:'7f6c0f8d7d88377743c7ccf0396ff4f2cff69fff487967f2e2f3f9892fb40eb4'},envelope);
 const ids=[...new Set(manifest.groups.map(g=>g.chunkId))].sort().slice(start,end);
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const camera=new Entity('scale-hlod-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.1,farClip:400,fov:75});app.root.addChild(camera);
 const light=new Entity('scale-hlod-light');light.addComponent('light',{type:'directional',color:new Color(1,1,1),intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);containers.enableVerifiedTextureSharing(envelope.resources);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},maxInstancesPerFrame:32,visualDependencies:dependencies,worksetBudget:{visualBytes:32*1024*1024,supportBytes:8*1024*1024,predictedBytes:0,predictedChunks:0}});
 loader.index(registry);
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{
  app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true;
 });
 const at=async(v:{pos:Vec3;target:Vec3})=>{camera.setPosition(v.pos);camera.lookAt(v.target);await capture();return capture()};
 const views=(b:BoundingBox)=>{
  const c=b.center.clone(),h=b.halfExtents,x=Math.max(2,h.x*.8),z=Math.max(2,h.z*.8),y=b.getMin().y+1.55;
  return [{pos:new Vec3(c.x-x,y,c.z+z*.2),target:new Vec3(c.x+x,y-.1,c.z-z*.2)},
   {pos:new Vec3(c.x+x*.2,y,c.z-z),target:new Vec3(c.x-x*.2,y-.2,c.z+z)},
   {pos:new Vec3(c.x+x*1.4,c.y+Math.max(3,h.y*1.2),c.z+z*1.4),target:c.clone()}];
 };
 const meshes=(roots:Entity[])=>roots.flatMap(r=>(r.findComponents('render') as RenderComponent[]).flatMap(c=>c.meshInstances??[]));
 const bounds=(ms:ReturnType<typeof meshes>)=>ms.reduce((b,m)=>{b.add(m.aabb);return b},ms[0].aabb.clone());
 const compare=(b:Awaited<ReturnType<typeof capture>>,a:Awaited<ReturnType<typeof capture>>)=>{
  let big=0,sum=0,visible=0;
  for(let i=0;i<b.pixels.length;i+=4){
   const d=Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[i+k]-a.pixels[i+k])));if(d>8)big++;sum+=d;
   if(Math.max(...[0,1,2].map(k=>Math.abs(b.pixels[i+k]-b.pixels[k])))>8)visible++;
  }
  return [b.draws,a.draws,big/(b.pixels.length/4),sum/(b.pixels.length/4),visible];
 };
 const exact=(a:Uint8Array,b:Uint8Array)=>a.every((v,i)=>v===b[i]);
 const warm=async(parent:Entity,signal:AbortSignal)=>{parent.enabled=true;const f=await capture();parent.enabled=false;signal.throwIfAborted();const p=gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram|null;return f.draws>0&&!!p&&gl.getProgramParameter(p,gl.LINK_STATUS)===true};
 const view={distance:30,fovY:75*Math.PI/180,viewportHeight:144};
 const rows:{id:string;pass:boolean;before:number;after:number;maxLarge:number;maxMean:number;restored:boolean;reason?:string}[]=[];
 const combined:{chunkId:string;pass:boolean;groups:string[];before:number;after:number;maxLarge:number;maxMean:number;restored:boolean}[]=[];
 const measure=(r:number[][],restored:boolean)=>({before:r.reduce((n,x)=>n+x[0],0),after:r.reduce((n,x)=>n+x[1],0),maxLarge:Math.max(...r.map(x=>x[2])),maxMean:Math.max(...r.map(x=>x[3])),restored});
 const gate=(r:number[][],restored:boolean)=>restored&&r.every(x=>x[2]<.005&&x[3]<.5)&&r.reduce((n,x)=>n+x[0]-x[1],0)>0&&r.some(x=>x[0]>x[1]&&x[4]>300);
 app.start();
 try{
  await capture();const initialTextures=new Set(device.textures),initialBuffers=new Set(device.buffers);
  for(const id of ids){
   const lease=await loader.stageWorkset([id]);const s=support.size,v=containers.residencyDiagnostics.liveInstances,b=loader.worksetBudgetDiagnostics!.visualBytes;
   const accepted:{group:HlodGroup;lease:HlodLease}[]=[];
   try{
    const roots=loader.getSlot(id)!.mounted!.roots,chunkViews=views(bounds(meshes(roots)));
    for(const group of manifest.groups.filter(g=>g.chunkId===id)){
     let candidate:HlodLease|undefined;
     try{
      const members=roots.filter(r=>group.members.some(m=>m.instanceId===r.name)),ms=meshes(members);
      check(ms.length===group.primitivesBefore,'primitive identity');
      const vv=views(bounds(ms)),before=[];for(const x of vv)before.push(await at(x));
      candidate=await loader.prepareHlodGroup(group,warm);
      check(candidate.update(view)==='parent','parent not selected');
      const result=[];for(let i=0;i<vv.length;i++)result.push(compare(before[i],await at(vv[i])));
      candidate.update({...view,forceChildren:true});const restored=exact(before[0].pixels,(await at(vv[0])).pixels);
      const pass=gate(result,restored);rows.push({id:group.id,pass,...measure(result,restored)});
      if(pass){accepted.push({group,lease:candidate});candidate=undefined}
     }catch(e){rows.push({id:group.id,pass:false,before:0,after:0,maxLarge:1,maxMean:255,restored:false,reason:String(e)})}
     finally{candidate?.release()}
     check(support.size===s&&containers.residencyDiagnostics.liveInstances===v+accepted.length,'individual S/V ownership mismatch '+group.id);
    }
    if(accepted.length){
     const before=[];for(const x of chunkViews)before.push(await at(x));
     check(accepted.every(a=>a.lease.update(view)==='parent'),'combined selection incomplete');
     const result=[];for(let i=0;i<chunkViews.length;i++)result.push(compare(before[i],await at(chunkViews[i])));
     for(const a of accepted)a.lease.update({...view,forceChildren:true});
     const restored=exact(before[0].pixels,(await at(chunkViews[0])).pixels);
     combined.push({chunkId:id,groups:accepted.map(a=>a.group.id),pass:gate(result,restored),...measure(result,restored)});
    }
   }finally{
    for(const a of accepted)a.lease.release();
    check(support.size===s&&containers.residencyDiagnostics.liveInstances===v&&loader.worksetBudgetDiagnostics!.visualBytes===b,'source residency changed '+id);
    lease.release();containers.clear();
    check(support.size===0&&loader.worksetBudgetDiagnostics!.reservations===0&&containers.residencyDiagnostics.liveInstances===0&&containers.textureSharingDiagnostics!.references===0,'exit leak '+id);
    check([...device.buffers].every(b=>initialBuffers.has(b))&&[...device.textures].every(t=>initialTextures.has(t)),'device leak '+id);
   }
  }
  return {renderer,rows,combined,after:support.size,chunks:ids.length};
 }finally{app.destroy();canvas.remove()}
}
