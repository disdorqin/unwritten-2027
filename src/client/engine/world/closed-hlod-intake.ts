/** Explicit C-verified P01 closed-resource review in D's existing host.
 * Never moves the player, changes authoritative domain or starts a renderer.
 * Parent draw warmup uses a temporary private layer/camera and GPU readback
 * within the same Application. All children and S stay live. */
import {Color,Entity,Layer,RenderTarget,Texture,Vec3,PIXELFORMAT_RGBA8,type Application,type RenderComponent,type LightComponent} from 'playcanvas';
import {loadCandidateRegistry,loadCandidateHlod,loadCandidateVisualDependencies} from './candidate-registry';
import {configureDecoders} from '../assets/registry';
import type {DomainLoader} from './domain-loader';
import type {HlodLease,HlodManifest} from '../rendering/static-hlod';
export const P01_HLOD_PIN={uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json',sha256:'7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e'};
const MINE_PIN={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
export const P01_HLOD_MESHOPT_PIN={uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-meshopt.json',sha256:'e6744106bf55f76ae31c7280eeadc161fa351fa52d8e921e7c26a7a6694c99d4'};
export async function loadClosedHlod(signal?:AbortSignal,preferCompressed=false){
 const {registry,envelope}=await loadCandidateRegistry(MINE_PIN,{signal});
 const manifest=await loadCandidateHlod(P01_HLOD_PIN,envelope,{signal});
 const visualDependencies=await loadCandidateVisualDependencies({uri:'/models/world-v4/underground/runtime/c-p01-closed.visual-dependencies.json',sha256:'0de8582bac6916e5f8d48017c63cf03fcd44fc352289d75c7097ca658e334cc8'},envelope,{signal});
 if(visualDependencies.size!==76)throw Error('P01 visual dependency closure mismatch');
 const groupBytes=manifest.groups.reduce((n,g)=>n+g.bytes,0);
 if(manifest.groups.length!==12||new Set(manifest.groups.map(g=>g.id)).size!==12||
 !manifest.groups.every(g=>envelope.chunkIds.includes(g.chunkId)&&g.domainId==='underground/mine')||
 manifest.groups.reduce((n,g)=>n+g.members.length,0)!==267||groupBytes!==10468776||
 envelope.resources.filter(r=>r.kind==='V').reduce((n,r)=>n+r.bytes,0)+groupBytes>32*1024*1024||
 envelope.resources.filter(r=>r.kind==='S').reduce((n,r)=>n+r.bytes,0)>8*1024*1024)throw Error('P01 HLOD fixed closed resource scope mismatch');
 if(!preferCompressed)return {registry,envelope,manifest,visualDependencies,compressed:undefined,selectionFailure:undefined};
 try{
  const compressed=await loadCandidateHlod(P01_HLOD_MESHOPT_PIN,envelope,{signal});
  const extra=compressed as HlodManifest&{uncompressedCompanionSha256?:string;decodedBufferViews?:number;decodedBytes?:number;decoder?:{name:string;version:string}};
  if(extra.uncompressedCompanionSha256!==P01_HLOD_PIN.sha256||extra.decodedBufferViews!==566||extra.decodedBytes!==10319184||
    extra.decoder?.name!=='meshoptimizer'||extra.decoder.version!=='0.22.0'||compressed.groups.length!==manifest.groups.length||
    compressed.groups.reduce((n,g)=>n+g.bytes,0)!==4011980)throw Error('compressed HLOD scope mismatch');
  for(const [i,g] of compressed.groups.entries()){
   const raw=manifest.groups[i]!;
   const {uri,sha256,bytes,encoding,uncompressed,...rest}=g as typeof g&{encoding?:string;uncompressed?:{uri:string;sha256:string;bytes:number}};
   const {uri:rawUri,sha256:rawSha,bytes:rawBytes,...rawRest}=raw;
   if(uri!==rawUri.replace(/\.glb$/,'.meshopt.glb')||encoding!=='EXT_meshopt_compression'||
     !/^[0-9a-f]{64}$/.test(sha256)||!Number.isSafeInteger(bytes)||bytes<=0||
     uncompressed?.uri!==rawUri||uncompressed.sha256!==rawSha||uncompressed.bytes!==rawBytes||
     JSON.stringify(rest)!==JSON.stringify(rawRest))throw Error('compressed HLOD member/source mismatch '+g.id);
  }
  return {registry,envelope,manifest,visualDependencies,compressed,selectionFailure:undefined};
 }catch(error){
  signal?.throwIfAborted();return {registry,envelope,manifest,visualDependencies,compressed:undefined,selectionFailure:String(error)};
 }
}
export async function preparePreferredClosedHlod(app:Application,loader:DomainLoader,selection:Awaited<ReturnType<typeof loadClosedHlod>>,signal:AbortSignal,preferCompressed:boolean){
 let fallback=selection.selectionFailure;
 if(preferCompressed&&selection.compressed){
  try{
   await configureDecoders({meshopt:{bundled:true}});
   signal.throwIfAborted();
   const result=await prepareClosedHlod(app,loader,selection.compressed,signal);
   return {...result,encoding:'meshopt',fallback:null};
  }catch(error){signal.throwIfAborted();fallback=String(error);}
 }
 const result=await prepareClosedHlod(app,loader,selection.manifest,signal);
 return {...result,encoding:'raw',fallback:preferCompressed?(fallback??'compressed companion unavailable'):null};
}
const W=96,H=96;
async function frame(app:Application,signal:AbortSignal){
 signal.throwIfAborted();
 await new Promise<void>((resolve,reject)=>{
  const cleanup=()=>{app.off('frameend',end);signal.removeEventListener('abort',abort);};
  const end=()=>{cleanup();resolve();};
  const abort=()=>{cleanup();reject(new DOMException('HLOD offscreen frame cancelled','AbortError'));};
  app.on('frameend',end);signal.addEventListener('abort',abort,{once:true});app.renderNextFrame=true;
 });
 signal.throwIfAborted();
}
export async function warmParent(app:Application,parent:Entity,signal:AbortSignal){
 const components=parent.findComponents('render') as RenderComponent[];
 const meshes=components.flatMap(c=>c.meshInstances??[]);
 if(!meshes.length)throw Error('empty HLOD parent');
 const oldLayers=components.map(c=>[...c.layers]);
 const lights=parent.findComponents('light') as LightComponent[],oldLightLayers=lights.map(c=>[...c.layers]);
 const bounds=meshes.reduce((b,m)=>{b.add(m.aabb);return b;},meshes[0]!.aabb.clone());
 const center=bounds.center.clone(),half=bounds.halfExtents.clone(),radius=Math.max(1,half.length());
 const layer=new Layer({name:'closed-hlod-warm-only'});
 const tex=new Texture(app.graphicsDevice,{width:W,height:H,format:PIXELFORMAT_RGBA8,mipmaps:false,name:'closed-hlod-readback'});
 const target=new RenderTarget({colorBuffer:tex,depth:true,samples:1});
 const camera=new Entity('closed-hlod-warm-camera');
 let pixels=0;
 try{
  app.scene.layers.push(layer);
  camera.addComponent('camera',{layers:[layer.id],renderTarget:target,clearColor:new Color(.11,.03,.83,1),nearClip:.05,farClip:radius*8+10,fov:60,priority:-100});
  app.root.addChild(camera);
  // Empty reference frame, then parent only. Source children stay on their
  // original layers and cannot contaminate this render target. Closed rooms
  // and one-sided interior walls can be invisible in an exterior oblique
  // view; test actual eye-level views before rejecting. Keep the same
  // threshold and use each view's own baseline.
  for(const c of components)c.layers=[layer.id];
  for(const c of lights)c.layers=[layer.id];
  const x=Math.max(2,half.x*.8),z=Math.max(2,half.z*.8),y=bounds.getMin().y+1.55;
  const views=[
    {position:center.clone().add(new Vec3(radius*1.5,radius*1.2,radius*1.5)),target:center},
    {position:new Vec3(center.x-x,y,center.z+z*.2),target:new Vec3(center.x+x,y-.1,center.z-z*.2)},
    {position:new Vec3(center.x+x*.2,y,center.z-z),target:new Vec3(center.x-x*.2,y-.2,center.z+z)},
    {position:center.clone().add(new Vec3(-radius*1.5,-radius*1.2,-radius*1.5)),target:center},
  ];
  for(const view of views){
   camera.setPosition(view.position);camera.lookAt(view.target);
   parent.enabled=false;await frame(app,signal);
   const baseline=(await tex.read(0,0,W,H,{renderTarget:target,immediate:true})).slice();
   signal.throwIfAborted();parent.enabled=true;await frame(app,signal);
   const after=await tex.read(0,0,W,H,{renderTarget:target,immediate:true});
   signal.throwIfAborted();
   if(!(baseline instanceof Uint8Array)||!(after instanceof Uint8Array)||baseline.length!==W*H*4||after.length!==baseline.length)throw Error('HLOD GPU readback unavailable');
   pixels=0;
   for(let i=0;i<after.length;i+=4)if(Math.max(...[0,1,2].map(j=>Math.abs(after[i+j]!-baseline[i+j]!)))>8)pixels++;
   if(pixels>=16)break;
  }
  if(pixels<16)throw Error('HLOD parent not visibly drawn '+parent.name);
  return pixels;
 }finally{
  parent.enabled=false;
  for(const [i,c] of components.entries())c.layers=oldLayers[i]!;
  for(const [i,c] of lights.entries())c.layers=oldLightLayers[i]!;
  camera.destroy();app.scene.layers.remove(layer);target.destroy();tex.destroy();
 }
}
export async function prepareClosedHlod(app:Application,loader:DomainLoader,manifest:HlodManifest,signal:AbortSignal){
 const leases:HlodLease[]=[],drawn:{id:string;pixels:number}[]=[];
 const ids=new Set(manifest.groups.map(g=>g.chunkId));
 const counts=()=>loader.report().chunks.filter(c=>ids.has(c.chunkId)).reduce((n,c)=>({colliders:n.colliders+c.runtime.colliders,blockers:n.blockers+c.runtime.blockers}),{colliders:0,blockers:0});
 const before=counts();
 const view={distance:30,fovY:75*Math.PI/180,viewportHeight:180};
 let restored=false;
 try{
  for(const group of manifest.groups){
   signal.throwIfAborted();
   let pixels=0;
   const lease=await loader.prepareHlodGroup(group,async(parent,s)=>{pixels=await warmParent(app,parent,s);return pixels>=16;},signal);
   leases.push(lease);drawn.push({id:group.id,pixels});
  }
  if(!leases.every(l=>l.update(view)==='parent'))throw Error('HLOD selection not ready');
  await frame(app,signal);
  const selected=counts();
  if(selected.colliders!==before.colliders||selected.blockers!==before.blockers)throw Error('HLOD changed source support');
  for(const l of leases)l.update({...view,forceChildren:true});
  restored=leases.every(l=>l.mode==='children');
  if(!restored)throw Error('HLOD fallback failed');
  return {groups:leases.length,members:manifest.groups.reduce((n,g)=>n+g.members.length,0),
   extraEncodedBytes:manifest.groups.reduce((n,g)=>n+g.bytes,0),drawn,restored,sourceColliders:before.colliders,selectedColliders:selected.colliders,sourceBlockers:before.blockers,selectedBlockers:selected.blockers,
   playerEntry:false,authority:'none',scope:'closed-offscreen-diagnostic',fullHostBudget:false};
 }finally{for(const l of leases.reverse())l.release();}
}
