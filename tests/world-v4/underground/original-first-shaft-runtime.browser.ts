import {Application,Color,Entity,createGraphicsDevice,DEVICETYPE_WEBGL2,Vec3,type RenderComponent} from 'playcanvas';
import {ContainerRegistry,type LoadKey,type LoadedContainer} from '../../../src/client/engine/assets/registry';
import {verifyOriginalFirstShaftManifest,originalFirstShaftManifestPin,bindOriginalFirstShaftVisual} from '../../../src/client/engine/world/original-first-shaft';
const check=(v:unknown,msg:string)=>{if(!v)throw Error(msg)};
export async function runOriginalFirstShaft(){
 const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;document.body.appendChild(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false});
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.65,.65,.65);app.scene.clusteredLightingEnabled=false;
 const camera=new Entity('first-shaft-review-camera');camera.addComponent('camera',{clearColor:new Color(.03,.04,.06),nearClip:.05,farClip:140,fov:75});app.root.addChild(camera);
 const light=new Entity('first-shaft-review-light');light.addComponent('light',{type:'directional',intensity:1,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 const containers=new ContainerRegistry(app,0,0),parent=new Entity('first-shaft-review-only');
 const entries:{key:LoadKey;entry:LoadedContainer;entity:Entity}[]=[];
 const capture=()=>new Promise<{pixels:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);resolve({pixels,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame})});app.renderNextFrame=true});
 const bytes=async(uri:string)=>{const res=await fetch(uri);check(res.ok,'missing '+uri);return res.arrayBuffer()};
 app.start();
 try{
  await capture();const blank=(await capture()).pixels,buffers=new Set(device.buffers),textures=new Set(device.textures),roots=app.root.children.length;
  const m=await verifyOriginalFirstShaftManifest(await bytes(originalFirstShaftManifestPin.uri));
  for(const p of m.assets){
   const key:LoadKey={assetId:'review:first-shaft:'+p.id,revision:p.sha256,uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[p]};
   const entry=await containers.load(key);check(containers.acquire(key),'first visual lease absent');
   const entity=entry.instantiate('original-first-review-'+p.id);parent.addChild(entity);entries.push({key,entry,entity});
  }
  app.root.addChild(parent);
  const v=bindOriginalFirstShaftVisual(parent,m.geometry),g=m.geometry,renders=parent.findComponents('render') as RenderComponent[];
  const clockBytes=await bytes(m.sourceClock.uri),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',clockBytes)),x=>x.toString(16).padStart(2,'0')).join('');
  check(hash===m.sourceClock.sha256&&clockBytes.byteLength===m.sourceClock.bytes,'first clock pin mismatch');
  const clock=JSON.parse(new TextDecoder().decode(clockBytes));check(clock.length===502,'first clock source count');
  check(v.cover.enabled&&!v.root.enabled&&!v.cage.enabled,'closed first shaft not sealed');
  v.updateAccepted({coverOpen:true},0);check(!v.cover.enabled&&v.root.enabled&&!v.cage.enabled&&!v.rope.enabled,'open idle state mismatch');
  let maxCageError=0,maxRopeError=0,maxEyeError=0,maxRotationError=0,maxLampError=0;
  const dist=(a:{x:number;y:number;z:number},b:number[])=>Math.hypot(a.x-b[0],a.y-b[1],a.z-b[2]);
  for(const row of clock){
   const p=v.updateAccepted({coverOpen:true,ride:{first:row.first,departedAt:0,travelMs:25000}},row.progress*25000)!;
   maxCageError=Math.max(maxCageError,dist(v.cage.getPosition(),row.cagePosition));
   maxEyeError=Math.max(maxEyeError,Math.hypot(p.eye.east-row.eye.east,p.eye.north-row.eye.north,p.eye.height-row.eye.height));
   const q=v.cage.getLocalRotation(),r=Math.abs(q.z-Math.sin(row.cageRotation/2));maxRotationError=Math.max(maxRotationError,r);
   if(row.ropeVisible){
    const q=v.rope.getLocalRotation(),a=row.ropeQuaternion,dot=Math.abs(q.x*a[0]+q.y*a[1]+q.z*a[2]+q.w*a[3]);
    maxRopeError=Math.max(maxRopeError,dist(v.rope.getPosition(),row.ropePosition),dist(v.rope.getLocalScale(),row.ropeScale),Math.abs(1-dot));
   }
   maxLampError=Math.max(maxLampError,Math.abs(v.lamp.light!.intensity/v.baseIntensity-row.lampIntensity/9));
   check(p.blackout===row.blackout&&v.root.enabled===row.visible&&v.rope.enabled===(row.ropeVisible&&row.visible)&&v.lamp.enabled===row.lampVisible&&v.doors.every((d,i)=>Math.abs(d.getLocalRotation().y-Math.sin(row.doorAngles[i]/2))<1e-7),'first clock state mismatch '+JSON.stringify(row));
  }
  check(maxCageError<1e-4&&maxRopeError<1e-4&&maxEyeError<1e-4&&maxRotationError<1e-6&&maxLampError<1e-6,'first clock transform drift');
  const view=async(position:Vec3,target:Vec3)=>{camera.setPosition(position);camera.lookAt(target);await capture();const f=await capture();check(f.draws>0&&f.pixels.some((v,i)=>v!==blank[i]),'blank first shaft view');return f.draws};
  const s=g.shaft,pool=g.pool;
  v.showIdle(false);const closed=await view(new Vec3(s.east+3,s.height+3,-s.north+4),new Vec3(s.east,s.height,-s.north));
  v.showIdle(true);const opened=await view(new Vec3(s.east+3,s.height+3,-s.north+4),new Vec3(s.east,s.height,-s.north));
  const mid=v.apply(true,.5),ride=await view(new Vec3(mid.position.x,mid.position.y+1.6,mid.position.z),new Vec3(mid.position.x+.5,mid.position.y+.9,mid.position.z));
  v.showIdle(true);const poolDraw=await view(new Vec3(pool.east,pool.height+1.8,-pool.north),new Vec3(pool.east+1,pool.height,-pool.north+1));
  // Water remains a visual; exact source bed and water height are distinct.
  const water=parent.findByName('underground-mine-water') as Entity;
  check(water&&g.bed.zone==='pool'&&Math.abs(g.bed.floor+g.bed.waterDepth-pool.height)<.001,'original water/bed contract mismatch');
  const comp=water.findComponents('render') as RenderComponent[];let waterVerts=0,maxWaterError=0;
  for(const r of comp)for(const mi of r.meshInstances??[]){if(!mi.mesh)continue;const ps:number[]=[];mi.mesh.getPositions(ps);for(let i=0;i<ps.length;i+=3){const p=mi.node.getWorldTransform().transformPoint(new Vec3(ps[i],ps[i+1],ps[i+2]));if(Math.hypot(p.x-pool.east,-p.z-pool.north)<4){maxWaterError=Math.max(maxWaterError,Math.abs(p.y-pool.height));waterVerts++}}}
  check(waterVerts>0&&maxWaterError<.002,'decoded pool water not at original datum');
  for(const e of entries.reverse()){containers.disposeInstance(e.entry,e.entity);containers.release(e.key);containers.unload(e.key)}entries.length=0;parent.destroy();await capture();
  check(containers.residencyDiagnostics.liveInstances===0&&app.root.children.length===roots,'first shaft visual leak');
  const extraBuffers=[...device.buffers].filter(b=>!buffers.has(b)).length,extraTextures=[...device.textures].filter(t=>!textures.has(t)).length;
  return {renderer,renders:renders.length,clock:clock.length,maxCageError,maxRopeError,maxEyeError,maxRotationError,maxLampError,views:[closed,opened,ride,poolDraw],waterVerts,maxWaterError,after:0,extraBuffers,extraTextures,authority:'none'};
 }finally{for(const e of entries.reverse()){containers.disposeInstance(e.entry,e.entity);containers.release(e.key);containers.unload(e.key)}parent.destroy();containers.clear();app.destroy();canvas.remove()}
}
