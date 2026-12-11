/** Actual pinned R30 crystal decode + native V/S lifecycle, isolated from formal host. */
import {Application,Color,Entity,Vec3,createGraphicsDevice,DEVICETYPE_WEBGL2} from 'playcanvas';
import {loadOriginalCrystal,originalCrystalPins,originalCrystalChunk,originalCrystalDynamicRoot,originalCrystalDomain,originalCrystalWorld,originalCrystalTrailEast,originalCrystalFloor,syncOriginalCrystalArt} from '../../src/client/engine/world/original-crystal';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ContainerRegistry} from '../../src/client/engine/assets/registry';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
const check=(v:unknown,m:string)=>{if(!v)throw Error(m)};
async function run(){
 const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;document.body.append(canvas);
 const device=await createGraphicsDevice(canvas,{deviceTypes:[DEVICETYPE_WEBGL2],antialias:false,alpha:false,powerPreference:'high-performance'});
 const gl=(device as unknown as {gl:WebGL2RenderingContext}).gl,ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):String(gl.getParameter(gl.RENDERER));
 check(/NVIDIA.*RTX 4060/i.test(renderer)&&!/SwiftShader/i.test(renderer),'not actual RTX: '+renderer);
 const app=new Application(canvas,{graphicsDevice:device});app.autoRender=false;app.scene.ambientLight=new Color(.42,.42,.48);
 const cam=new Entity('crystal-camera');cam.addComponent('camera',{clearColor:new Color(.01,.02,.03),nearClip:.05,farClip:350,fov:70});app.root.addChild(cam);
 const light=new Entity('test-sun');light.addComponent('light',{type:'directional',intensity:.7,castShadows:false});light.setEulerAngles(45,35,0);app.root.addChild(light);
 const support=new SupportIndex(),containers=new ContainerRegistry(app,0,0);
 containers.enableVerifiedTextureSharing(originalCrystalPins.visual);
 const loader=new DomainLoader({app,support,containers,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models',requireCompleteChunks:new Set([originalCrystalChunk]),yieldFrame:()=>new Promise(r=>requestAnimationFrame(()=>r())),scheduleVisualInstance:async(t)=>{const e=t.run();if(t.id.includes(originalCrystalDynamicRoot+':instantiate'))check(syncOriginalCrystalArt(e),'dynamic missing');return e;}});
 const draw=(read=false)=>new Promise<{draws:number;pixels?:Uint8Array}>(r=>{app.once('frameend',()=>{const pixels=read?new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4):undefined;if(pixels)gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);r({draws:(device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame,pixels})});app.renderNextFrame=true});
 const point=(n:number)=>{const e=originalCrystalTrailEast(n),h=originalCrystalFloor(e,n)!.height,p=originalCrystalWorld(e,n,h),m=Math.min(98.5,n+6),q=originalCrystalWorld(originalCrystalTrailEast(m),m,originalCrystalFloor(originalCrystalTrailEast(m),m)!.height);cam.setPosition(p.east,p.height+1.6,-p.north);cam.lookAt(new Vec3(q.east,q.height+1.45,-q.north));};
 app.start();
 try{
  point(-9);await draw();const initialB=new Set(device.buffers),initialT=new Set(device.textures),roots=app.root.children.length,blank=(await draw(true)).pixels!;
  const start=performance.now(),selection=await loadOriginalCrystal(new AbortController().signal);loader.indexVerifiedSelection(selection);const lease=await loader.stageWorkset([originalCrystalChunk]);const mountMs=performance.now()-start;
  check(lease.ready(),'atomic V/S not ready');check(support.diagnostics.analyticSurfaces===1,'missing S');
  const dynamic=loader.getSlot(originalCrystalChunk)?.mounted?.roots.find(e=>e.name===originalCrystalDynamicRoot);check(dynamic&&syncOriginalCrystalArt(dynamic),'dynamic art');
  check(dynamic!.findByName('r30-monkey-seat/stone')?.enabled===false,'monkey visible by default');
  const actual=await draw(true);let changed=0;for(let i=0;i<blank.length;i+=4)if(Math.abs(blank[i]!-actual.pixels![i]!)+Math.abs(blank[i+1]!-actual.pixels![i+1]!)+Math.abs(blank[i+2]!-actual.pixels![i+2]!)>3)changed++;
  check(changed>3000&&actual.draws>0,'no real pixels');
  const peak=containers.decodedResidencyDiagnostics;
  let frames=0,previous=performance.now(),began=previous;const wall:number[]=[],draws:number[]=[];
  const update=()=>point(-9+Math.min(102,(performance.now()-began)/8000*102));
  await new Promise<void>(resolve=>{const f=()=>{const now=performance.now();wall.push(now-previous);previous=now;frames++;draws.push((device as unknown as {_drawCallsPerFrame:number})._drawCallsPerFrame);if(now-began>=8000){app.off('update',update);app.off('frameend',f);app.autoRender=false;resolve()}};app.on('update',update);app.on('frameend',f);app.autoRender=true});
  lease.release();containers.clear();await draw();check(support.diagnostics.analyticSurfaces===0&&app.root.children.length===roots,'scene leak');
  const after={buffers:[...device.buffers].filter(b=>!initialB.has(b)).length,textures:[...device.textures].filter(t=>!initialT.has(t)).length};check(after.buffers===0&&after.textures===0,'GPU leak '+JSON.stringify(after));
  check(gl.getError()===gl.NO_ERROR,'GL error');const sorted=wall.slice(1).sort((a,b)=>a-b),p=(x:number)=>sorted[Math.ceil(sorted.length*x)-1],elapsed=previous-began;
  return {renderer,resolution:[1920,1080],mountMs,changed,frames,elapsed,fps:frames*1000/elapsed,wall:{p95:p(.95),p99:p(.99),max:sorted.at(-1),over25:sorted.filter(x=>x>25).length},draws:{min:Math.min(...draws),max:Math.max(...draws)},peak,after,authority:'none'};
 }finally{loader.exitDomain(originalCrystalDomain);containers.clear();app.destroy();canvas.remove()}
}
(window as unknown as {runOriginalCrystalGpu:typeof run}).runOriginalCrystalGpu=run;
