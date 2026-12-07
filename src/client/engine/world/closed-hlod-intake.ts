/** Explicit C-verified P01 closed-resource review in D's existing host.
 * Never moves the player, changes authoritative domain or starts a renderer.
 * Parent draw warmup uses a temporary private layer/camera and GPU readback
 * within the same Application. All children and S stay live. */
import {Color,Entity,Layer,RenderTarget,Texture,Vec3,PIXELFORMAT_RGBA8,type Application,type RenderComponent} from 'playcanvas';
import {loadCandidateRegistry,loadCandidateHlod} from './candidate-registry';
import type {DomainLoader} from './domain-loader';
import type {HlodLease,HlodManifest} from '../rendering/static-hlod';
export const P01_HLOD_PIN={uri:'/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json',sha256:'7f5fb7b13a9ddbc4a41a1da607b45d26376c5ac7729831bd34beaa65f9d5883e'};
const MINE_PIN={envelopeUri:'/models/world-v4/underground/runtime/c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'};
export async function loadClosedHlod(signal?:AbortSignal){
 const {registry,envelope}=await loadCandidateRegistry(MINE_PIN,{signal});
 const manifest=await loadCandidateHlod(P01_HLOD_PIN,envelope,{signal});
 const groupBytes=manifest.groups.reduce((n,g)=>n+g.bytes,0);
 if(manifest.groups.length!==12||new Set(manifest.groups.map(g=>g.id)).size!==12||
 !manifest.groups.every(g=>envelope.chunkIds.includes(g.chunkId)&&g.domainId==='underground/mine')||
 manifest.groups.reduce((n,g)=>n+g.members.length,0)!==267||groupBytes!==10468776||
 envelope.resources.filter(r=>r.kind==='V').reduce((n,r)=>n+r.bytes,0)+groupBytes>32*1024*1024||
 envelope.resources.filter(r=>r.kind==='S').reduce((n,r)=>n+r.bytes,0)>8*1024*1024)throw Error('P01 HLOD fixed closed resource scope mismatch');
 return {registry,manifest};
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
async function warmParent(app:Application,parent:Entity,signal:AbortSignal){
 const components=parent.findComponents('render') as RenderComponent[];
 const meshes=components.flatMap(c=>c.meshInstances??[]);
 if(!meshes.length)throw Error('empty HLOD parent');
 const oldLayers=components.map(c=>[...c.layers]);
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
  camera.setPosition(center.clone().add(new Vec3(radius*1.5,radius*1.2,radius*1.5)));
  camera.lookAt(center);app.root.addChild(camera);
  // Empty reference frame, then parent only. Source children stay on their
  // original layers and cannot contaminate this render target.
  for(const c of components)c.layers=[layer.id];
  parent.enabled=false;await frame(app,signal);
  const baseline=(await tex.read(0,0,W,H,{renderTarget:target,immediate:true})).slice();
  signal.throwIfAborted();parent.enabled=true;await frame(app,signal);
  const after=await tex.read(0,0,W,H,{renderTarget:target,immediate:true});
  signal.throwIfAborted();
  if(!(baseline instanceof Uint8Array)||!(after instanceof Uint8Array)||baseline.length!==W*H*4||after.length!==baseline.length)throw Error('HLOD GPU readback unavailable');
  for(let i=0;i<after.length;i+=4)if(Math.max(...[0,1,2].map(j=>Math.abs(after[i+j]!-baseline[i+j]!)))>8)pixels++;
  if(pixels<16)throw Error('HLOD parent not visibly drawn');
  return pixels;
 }finally{
  parent.enabled=false;
  for(const [i,c] of components.entries())c.layers=oldLayers[i]!;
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
