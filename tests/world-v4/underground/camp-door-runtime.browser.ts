import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3} from 'playcanvas';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {loadCandidateRegistry,loadCandidateDynamicBlockers} from '../../../src/client/engine/world/candidate-registry';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {LocalWalkSim,STEP_HEIGHT} from '../../../src/client/engine/player/walk-sim';
import {enToRender,quatToRender} from '../../../src/shared/world-v4/coordinates';
import type {DynamicBlockerSpec} from '../../../src/client/engine/world/dynamic-blocker';
type Door=DynamicBlockerSpec&{portalPoint:number[];outside:number[];inside:number[]};
const check=(x:unknown,m:string)=>{if(!x)throw Error(m)};
const foot=(v:number[])=>({east:v[0],north:v[1],height:v[2]});
export async function runCampDoors(routes:{chunkId:string;points:number[][]}[],city=false){
 const base='/models/world-v4/underground/runtime/';
 const domain=city?'underground/warrior-city':'underground/mine';
 const {registry,envelope}=await loadCandidateRegistry(city?{envelopeUri:base+'c-full-closed-r2.envelope.json',envelopeSha256:'9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8',selectionId:'c-full-closed-r2'}:{envelopeUri:base+'c-p01-closed.envelope.json',envelopeSha256:'5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce',selectionId:'c-p01-closed'});
 const specs=(await loadCandidateDynamicBlockers(city?{uri:base+'c-full-closed-r2.door-states.json',sha256:'0c6ea29d0f9ea0a2c0c4bf19fc338d18ce284d92aa0a00b6fe048db7f1dc0ce9'}:{uri:base+'c-p01-closed.camp-door-states.json',sha256:'3f89384ee4f5545fd4bcde3aa07483dd80b7a4623401d524bb66a7d0750a4ca6'},envelope) as Door[]).filter(d=>d.domainId===domain);
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.7,.7,.7);app.scene.clusteredLightingEnabled=false;
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const camera=new Entity('camp-door-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:100,fov:75});app.root.addChild(camera);
 const light=new Entity('camp-door-light');light.addComponent('light',{type:'directional',intensity:.9,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);containers.enableVerifiedTextureSharing(envelope.resources);
 let epoch=0;
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',yieldFrame:async()=>{},resourceIdentity:()=>({backendGeneration:'webgl2',deviceGeneration:epoch})});
 loader.index(registry);app.start();
 const capture=()=>new Promise<Uint8Array>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve(pixels)});app.renderNextFrame=true});
 const frame=async()=>{await capture();return capture()};
 const look=(d:Door)=>{camera.setPosition(d.outside[0],d.outside[2]+1.6,-d.outside[1]);camera.lookAt(new Vec3(d.inside[0],d.inside[2]+1.4,-d.inside[1]))};
 const equal=(a:Uint8Array,b:Uint8Array)=>a.every((v,i)=>v===b[i]);
 const changed=(a:Uint8Array,b:Uint8Array)=>{let count=0;for(let i=0;i<a.length;i+=4)if(Math.max(...[0,1,2].map(k=>Math.abs(a[i+k]-b[i+k])))>8)count++;return count};
 const blocked=(d:Door)=>support.bodyBlocked({domainId:d.domainId,east:d.portalPoint[0],north:d.portalPoint[1],standH:d.portalPoint[2],radius:.27,bodyHeight:1.8});
 const match=(d:Door,state:'open'|'closed')=>{
  const root=loader.getSlot(d.chunkId)!.mounted!.roots.find(r=>r.name===d.instanceId)!;
  const p=enToRender(d.poses[state].position),q=quatToRender(d.poses[state].rotation),got=root.getLocalPosition(),rot=root.getLocalRotation();
  return Math.hypot(got.x-p[0],got.y-p[1],got.z-p[2])<1e-5&&Math.abs(Math.abs(rot.x*q[0]+rot.y*q[1]+rot.z*q[2]+rot.w*q[3])-1)<1e-6;
 };
 const walk=(d:Door,points:number[][])=>{
  const sim=new LocalWalkSim(foot(points[0]),support);sim.setDomainId(d.domainId);
  let frames=0,maxIntermediateHeightError=0;
  for(const t of points.slice(1)){
   const target=foot(t);let stuck=0;
   for(let k=0;k<3000;k++){
    const pose=sim.pose,dx=target.east-pose.east,dy=target.north-pose.north,dist=Math.hypot(dx,dy);
    if(dist<.006)break;
    const mag=Math.min(1,dist/(7.5/60));sim.update(1/60,{forward:dy/dist*mag,right:dx/dist*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});frames++;
    if(Math.hypot(sim.pose.east-pose.east,sim.pose.north-pose.north)<1e-8)stuck++;else stuck=0;
    if(stuck>=12||!sim.pose.grounded)return {pass:false,frames,blocked:sim.blockedCount,final:sim.pose};
   }
   const heightError=Math.abs(sim.pose.height-target.height);maxIntermediateHeightError=Math.max(maxIntermediateHeightError,heightError);
   // Circle contact may legitimately step onto the next authored tread
   // just before its waypoint. Intermediate errors are bounded by the
   // public step limit, but final landing must match the real floor.
   if(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)>.006||heightError>(t===points.at(-1)?.05:STEP_HEIGHT+.001))return {pass:false,frames,blocked:sim.blockedCount,final:sim.pose};
  }
  return {pass:true,frames,blocked:sim.blockedCount,maxIntermediateHeightError,final:sim.pose};
 };
 try{
  const ids=city?registry.chunks.filter(c=>c.domainId===domain).map(c=>c.chunkId):['uw.c.connected.camp-campus-return-linked',...specs.map(d=>d.chunkId)];
  for(const id of ids)check((await loader.mountChunk(id,{requireReady:true})).state==='mounted','mount failed '+id);
  const sCount=support.size,vCount=containers.residencyDiagnostics.liveInstances;
  const bindings=[],rows=[],closedFrames:Uint8Array[]=[];
  let wrongPin=false;
  try{await loader.prepareDynamicBlocker({...specs[0],collisionSha256:'0'.repeat(64)})}catch{wrongPin=true}
  check(wrongPin,'incorrect S identity admitted');
  for(const d of specs){
   const b=await loader.prepareDynamicBlocker(d);bindings.push(b);
   check(b.state==='source'&&blocked(d)===city,'source state altered on binding '+d.chunkId);
   look(d);const original=await frame();
   check(b.setStateFromAuthority('closed',1)&&blocked(d)&&match(d,'closed'),'closed V/S state failed '+d.chunkId);
   const closed=await frame();closedFrames.push(closed);
   if(city)check(equal(original,closed),'already-closed source V changed '+d.chunkId);
   const closedIn=walk(d,[d.outside,d.inside]),closedOut=walk(d,[d.inside,d.outside]);
   check(!closedIn.pass&&!closedOut.pass,'closed traversal passed '+d.chunkId);
   check(!b.setStateFromAuthority('open',0)&&!b.setStateFromAuthority('open',1)&&b.setStateFromAuthority('closed',1),'stale revision handling failed');
   check(b.setStateFromAuthority('open',2)&&!blocked(d)&&match(d,'open'),'open V/S state failed '+d.chunkId);
   const changedPixels=changed(city?closed:original,city?await frame():closed);check(changedPixels>100,'actual door pixels did not change '+d.chunkId);
   const openIn=walk(d,[d.outside,d.inside]),openOut=walk(d,[d.inside,d.outside]),full=walk(d,routes.find(r=>r.chunkId===d.chunkId)!.points);
   check(openIn.pass&&openOut.pass&&full.pass,'open route failed '+JSON.stringify({id:d.chunkId,openIn,openOut,full}));
   check(b.setStateFromAuthority('closed',3)&&blocked(d)&&equal(closed,await frame()),'second closure not exact');
   rows.push({chunkId:d.chunkId,changedPixels,closedIn,closedOut,openIn,openOut,full});
  }
  check(support.size===sCount&&containers.residencyDiagnostics.liveInstances===vCount,'door state changed V/S counts');
  // A new device generation or LOD tier must not restore the source-open V
  // while preserving a closed S. The same authority binding follows the tier.
  epoch++;const reports=await loader.refreshMountedResources();
  check(reports.length===ids.length&&reports.every(r=>r.state==='mounted'&&!r.error),'door refresh failed');
  for(let i=0;i<specs.length;i++){
   const d=specs[i],b=bindings[i];look(d);
   check(b.valid()&&b.state==='closed'&&blocked(d)&&match(d,'closed')&&equal(closedFrames[i],await frame()),'closed door changed on device generation '+d.chunkId);
  }
  loader.exitDomain(domain);containers.clear();
  check(bindings.every(b=>!b.valid()&&!b.setStateFromAuthority('open',4)),'stale binding resurrected exit');
  check(support.size===0&&containers.residencyDiagnostics.liveInstances===0&&containers.textureSharingDiagnostics!.references===0,'door exit leaked');
  return {rows,sourceS:sCount,sourceV:vCount,wrongPin,staleRejected:true,generationPreserved:true,after:support.size};
 }finally{loader.exitDomain(domain);containers.clear();app.destroy()}
}
