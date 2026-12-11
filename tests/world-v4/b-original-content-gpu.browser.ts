/** Isolated real GPU smoke test of B's restored outdoor presentation.
 * This does not include the production host, terrain, network or all-world FPS. */
import {Application,Color,Entity,Vec3,createGraphicsDevice,DEVICETYPE_WEBGL2} from 'playcanvas';
import {createOriginalTownClouds,createOriginalCloudState} from '../../src/client/engine/world/original-town-clouds';
import {createOriginalPlazaScenery} from '../../src/client/engine/world/original-plaza-scenery';
import {createOriginalStreetLamps,originalStreetLamps,streetLampGround} from '../../src/client/engine/world/original-street-lamps';
import {createOriginalTownLightTrail} from '../../src/client/engine/world/original-town-light-trail';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {townNightWeatherAt} from '../../src/shared/town-night-weather-cycle';
const check=(x:unknown,s:string)=>{if(!x)throw Error(s)};
const stats=(a:number[])=>{const s=a.slice().sort((x,y)=>x-y),p=(x:number)=>s[Math.max(0,Math.ceil(x*s.length)-1)]??0;return {p50:p(.5),p95:p(.95),p99:p(.99),max:s.at(-1)??0,over25:s.filter(x=>x>25).length,over100:s.filter(x=>x>100).length}};
async function runOriginalContentGpu(){
 const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;document.body.append(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false,powerPreference:'high-performance'});
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl;
 const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 check(/NVIDIA.*RTX 4060/i.test(renderer)&&!/SwiftShader/i.test(renderer),'requires real RTX4060: '+renderer);
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.5,.5,.5);
 const camera=new Entity('B-source-view');camera.addComponent('camera',{clearColor:new Color(.13,.19,.24),nearClip:.05,farClip:1200,fov:70});app.root.addChild(camera);
 const sun=new Entity('B-fixture-sun');sun.addComponent('light',{type:'directional',intensity:1.1,castShadows:false});sun.setEulerAngles(45,35,0);app.root.addChild(sun);
 const support=new SupportIndex();
 const draw=(read=false)=>new Promise<{pixels?:Uint8Array;draws:number}>(resolve=>{app.once('frameend',()=>{
  const p=read?new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4):undefined;
  if(p)gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,p);
  resolve({pixels:p,draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame});
 });app.renderNextFrame=true});
 const pixelDifference=(a:Uint8Array,b:Uint8Array)=>{let changed=0,sum=0;for(let i=0;i<a.length;i+=4){const d=Math.abs(a[i]!-b[i]!)+Math.abs(a[i+1]!-b[i+1]!)+Math.abs(a[i+2]!-b[i+2]!);if(d>3)changed++;sum+=d;}return {changed,mean:sum/(a.length/4*3)};};
 app.start();
 const epoch=Date.UTC(2026,11,11),weather={weather:'whiteout' as const,startedAt:epoch,nextChangeAt:epoch+600000,windEast:.6,windNorth:.8,windStrength:.71};
 const initial={buffers:new Set(device.buffers),textures:new Set(device.textures)};
 let cloud:ReturnType<typeof createOriginalTownClouds>|undefined,plaza:ReturnType<typeof createOriginalPlazaScenery>|undefined,lamps:ReturnType<typeof createOriginalStreetLamps>|undefined,trail:ReturnType<typeof createOriginalTownLightTrail>|undefined;
 try{
  await draw();const initialResources={buffers:new Set(device.buffers),textures:new Set(device.textures)};
  cloud=createOriginalTownClouds(app);
  const pure=createOriginalCloudState();let state=pure.update(epoch,{weather,night:false,sky:townNightWeatherAt(epoch,epoch)});
  for(let i=0;i<=24;i++){const now=epoch+i*5000,env={epochMs:now,dawnEpoch:epoch,weather};cloud.update(env,true);state=pure.update(now,{weather,night:!townNightWeatherAt(now,epoch).daylight,sky:townNightWeatherAt(now,epoch)});}
  const environment={epochMs:epoch+120000,dawnEpoch:epoch,weather};
  const skyPoint=(positions:Float32Array)=>{const p=[0,0,0];for(let i=0;i<4;i++)for(let j=0;j<3;j++)p[j]!+=positions[i*3+j]!/4;return new Vec3(...p as [number,number,number]);};
  const results=[];
  for(const [name,p] of [['white',skyPoint(state.whitePositions)],['smoke',skyPoint(state.smokePositions)]] as const){
   camera.setPosition(p.x-2,p.y-50,p.z+20);camera.lookAt(p);
   cloud.update(environment,false);await draw();const empty=await draw(true);
   cloud.update(environment,true);await draw();const actual=await draw(true);
   const diff=pixelDifference(empty.pixels!,actual.pixels!);check(actual.draws>0&&diff.changed>3000,name+' shader did not actually render '+JSON.stringify(diff));
   results.push({name,draws:actual.draws,...diff});
  }
  cloud.update(environment,false);
  camera.setPosition(224,15,-181);camera.lookAt(235,13,-202);await draw();const blank=await draw(true);
  plaza=createOriginalPlazaScenery(app,support);lamps=createOriginalStreetLamps(app,support,camera);trail=createOriginalTownLightTrail(app,support,()=>12,undefined);
  plaza.syncMounted(()=>true);lamps.syncMounted(()=>true);trail.syncMounted(()=>true);
  const night={epochMs:epoch+120000,dawnEpoch:epoch,night:{phase:'deep-night'}};
  lamps.update(night,true,.25);trail.update(night.epochMs,night.dawnEpoch);await draw();const lit=await draw(true);
  const plazaDiff=pixelDifference(blank.pixels!,lit.pixels!);check(plazaDiff.changed>5000,'plaza fixtures not visible');
  const current=lamps.stats(),plazaStats=plaza.stats(),loadedSupport=support.diagnostics.analyticSurfaces;
  check(current.mounted===80&&plazaStats.parts===883&&loadedSupport===99,'missing fixture closure '+loadedSupport);
  // Warm camera motion of the full restored outdoor companion set. Isolated
  // only; the real host still needs complete equal-quality A/B.
  let intervals:number[]=[],drawCounts:number[]=[],previous=performance.now(),start=previous,frames=0;
  const update=(dt:number)=>{const t=(performance.now()-start)*.0007;camera.setPosition(223+4*Math.sin(t),15,-190-3*Math.cos(t));camera.lookAt(230+10*Math.cos(t),13,-198);lamps!.update(night,true,dt);cloud!.update({...environment,epochMs:environment.epochMs+Math.round(performance.now()-start)},true);};
  await new Promise<void>(r=>{const f=()=>{const now=performance.now();intervals.push(now-previous);previous=now;frames++;drawCounts.push((device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame);if(now-start>=8000){app.off('frameend',f);app.off('update',update);app.autoRender=false;r();}};app.on('update',update);app.on('frameend',f);app.autoRender=true;});
  const elapsed=previous-start;
  trail.destroy();plaza.destroy();lamps.destroy();cloud.destroy();await draw();
  check(support.diagnostics.analyticSurfaces===0,'support leak');
  const after={buffers:[...device.buffers].filter(b=>!initialResources.buffers.has(b)).length,textures:[...device.textures].filter(t=>!initialResources.textures.has(t)).length};
  // Some backend-managed shader resources persist by design, but no mesh
  // buffer should remain owned by the retired companions.
  check(after.buffers===0,'companion GPU buffer leak '+JSON.stringify(after));
  check(gl.getError()===gl.NO_ERROR,'GL error after rendering');
  return {renderer,resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],clouds:results,plaza:{...plazaDiff,draws:lit.draws,parts:plazaStats.parts,lamps:current.mounted,support:loadedSupport},elapsed,frames,fps:frames*1000/elapsed,wall:stats(intervals.slice(1)),draws:stats(drawCounts),after,scope:'isolated-original-companions-not-formal-host'};
 }finally{trail?.destroy();plaza?.destroy();lamps?.destroy();cloud?.destroy();app.destroy();canvas.remove();}
}
(window as unknown as {runOriginalContentGpu:typeof runOriginalContentGpu}).runOriginalContentGpu=runOriginalContentGpu;
