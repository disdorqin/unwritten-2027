import {expect,type BrowserContext,type Page,type Response} from '@playwright/test';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalMineProductionRockPin as pin} from '../../src/shared/original-mine-production-rock-pin';
import {firstFallBed as bed} from '../../src/client/engine/world/first-fall-landing';
import {tsImport} from 'tsx/esm/api';
import {townNightWeatherAt} from '../../src/shared/town-night-weather-cycle';

/** QA reads the host after rendering, while the Presence clock keeps moving.
 * Search the preceding 70ms, at 1ms intervals, for one common rig sample.
 * This tolerates frame scheduling and rounded palette transitions without
 * allowing independent channel tolerances to excuse the wrong rig. */
function matchLiveRig(x:any,host:typeof import('../../src/client/engine/world/town-environment-host')){
 const {epochMs,dawnEpoch,weather}=x?.env??{};
 const light=x?.lighting;
 if(![epochMs,dawnEpoch,weather?.startedAt,weather?.nextChangeAt].every(Number.isFinite)||
  epochMs<weather.startedAt||epochMs>=weather.nextChangeAt||
  light?.key.enabled!==true||light.fog!=='none'||light.exposure!==1)return null;
 const same=(actual:number[]|null,expected:number[],epsilon:number)=>actual?.length===expected.length&&
  expected.every((v,i)=>Math.abs(v-actual[i]!)<=epsilon);
 for(let lag=0;lag<=70;lag++){
  const at=epochMs-lag;
  if(at<weather.startedAt)break;
  const rig=host.domainLightRig(x.domain,at,dawnEpoch);
  if(!rig)continue;
  const {ambient,key,intensity}=host.outdoorLightLevels(rig);
  if(same(light.ambient,[ambient.r,ambient.g,ambient.b],.0001)&&
   same(light.key.color,[key.r,key.g,key.b],.0001)&&Math.abs(light.key.power-intensity)<=.0001&&
   same(light.key.position,rig.sunDirection.map(v=>v*300),.025)&&
   // The installed key's world +Y points back toward its position; the light emits along -Y.
   same(light.key.axis,Array.from(rig.sunDirection),.00013)){
   const {dayIndex,phaseName}=townNightWeatherAt(at,dawnEpoch);
   return {at,dawnEpoch,dayIndex,phaseName,lag,weatherSince:weather.startedAt};
  }
 }
 return null;
}

/** First-bed camera diagnostic only. Fresh isolated ledger seed; no natural
 * descent, fake support, clock patch, or authority granted. One uninterrupted
 * authenticated session: real reload in a mine invokes survival recovery. */
export async function runRestoredMineRockProof(page:Page,context:BrowserContext){
 // Load the real host through tsx only inside this case: its original sources
 // use Vite JSON imports that Playwright's default loader cannot load.
 const rigHost:typeof import('../../src/client/engine/world/town-environment-host')=
  await tsImport('../../src/client/engine/world/town-environment-host.ts',import.meta.url);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);
 await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await page.setViewportSize({width:1280,height:800});
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,
  url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const ordinary=process.env.UW4_DAOT_MINE_DEFAULT==='1';
 const evidence:any={fixture:true,naturalRoute:false,mode:ordinary?'ordinary default art from an isolated saved first-bed foot, no presentation query':'one uninterrupted Presence session; proof-only visual off/on/off; no navigation between arms',clockControl:'live server clock only; require measured mine rig to match production at each arm and bound comparison to the same live weather/phase',errors:[],http:[],arms:{},stability:{}};
 const responses:Response[]=[];
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('response',r=>{
  const url=new URL(r.url());
  if(url.pathname===pin.uri)responses.push(r);
  if(r.status()>=400&&!url.pathname.endsWith('/favicon.ico'))evidence.http.push({status:r.status(),path:url.pathname});
 });
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const p=s.sim.pose,d=s.presence.currentDomain,app=s.host.app,scene=app.scene,env=s.presence.townEnvironment,
   mine=s.loader.getSlot('original-lower-return-mine-cut');
  const source=mine?.mounted?.roots.find((r:any)=>r.name==='original-lower-return-mine-cut.scene');
  const shell=source?.findComponents('render').flatMap((r:any)=>r.meshInstances.map((m:any)=>({r,m})))
   .find(({m}:any)=>m.mesh?.vertexBuffer?.numVertices===50646);
  const candidate=source?.findByName('original-mine-production-rock-r1');
  const candidateDraws=candidate?.findComponents('render').flatMap((r:any)=>
   r.meshInstances.map((m:any)=>({enabled:r.enabled,visible:m.visible,inFrame:!!m.visibleThisFrame,
    texture:!!m.material?.diffuseMap,indexed:!!m.mesh?.primitive[0]?.indexed,count:m.mesh?.primitive[0]?.count})))??[];
  const hit=s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}),
   scope=s.loader.getSpatialScopeAt(d,p.east,p.north,p.height),
   light=app.root.findByName('original-town-directional-key'),camera=app.root.findByName('slice:camera');
  const vec=(v:any)=>v?[v.x,v.y,v.z]:null,rgb=(v:any)=>v?[v.r,v.g,v.b]:null;
  const gallery=app.root.findByName('original-mine-gallery-first-frame');
  const galleryDraws=gallery?.findComponents('render').flatMap((r:any)=>r.meshInstances.map((m:any)=>({count:m.instancingData?.count??0,visible:!!m.visibleThisFrame})))??[];
  const rawKey={enabled:light?.enabled??null,power:light?.light?.intensity??null,
   color:rgb(light?.light?.color),position:vec(light?.getPosition()),axis:vec(light?.up),transform:vec(light?.getEulerAngles())};
  return {gallery:galleryDraws,domain:d,rev:s.presence.domainRevisionValue,sessionId:s.presence.id??null,navEpoch:performance.timeOrigin,
   status:s.presence.currentStatus,env:{epochMs:env?.epochMs??null,dawnEpoch:env?.dawnEpoch??null,weather:env?.weather??null},
   // A disabled key is not submitted to rendering. Its raw stored settings
   // remain in evidence, but its actual contribution is explicitly zero.
   lighting:{ambient:rgb(scene.ambientLight),fog:scene.fog?.type??null,fogColor:rgb(scene.fog?.color),exposure:scene.exposure,
    key:rawKey.enabled===false?{enabled:false}:rawKey},
   rawKey,scope:scope?{roomId:scope.roomId??null,layerId:scope.layerId??null}:null,
   pendingWorkset:!!s.domainWorksets.pending,streamedDomain:s.streamedDomain,worldGroundReady:s.worldGroundReady===true,
   neighbors:['original-first-fall-bed-r1','original-lower-return-mine-cut','original-lower-return-receiving-room','original-mine-camp-recovery-r1']
    .map(id=>({id,state:s.loader.getSlot(id)?.state??null})),
   pose:{...p},join:s.restoreJoin??null,cover:!document.getElementById('loading-cover')?.hidden,
   locked:s.presence.legacyTransportLocked,receipt:s.presence.protectedArrival?.receipt?.kind??null,
   trip:s.presence.undergroundProtectedTrip?.kind??null,bed:hit?{id:hit.canonicalId,height:hit.topH}:null,
   ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),owner:mine?.state,
   source:shell?{visible:shell.m.visible,inFrame:!!shell.m.visibleThisFrame,indexed:!!shell.m.mesh.primitive[0].indexed,
    count:shell.m.mesh.primitive[0].count,meshVertices:shell.m.mesh.vertexBuffer.numVertices,matrix:Array.from(shell.r.entity.getWorldTransform().data)}:null,
   candidate:!!candidate?.enabled,actualDraws:candidateDraws,canvas:[app.graphicsDevice.width,app.graphicsDevice.height,window.devicePixelRatio],
   camera:camera?.camera?{matrix:Array.from(camera.getWorldTransform().data),fov:camera.camera.fov,near:camera.camera.nearClip,far:camera.camera.farClip}:null};
 });
 async function shot(name:string,on:boolean){
  const before=responses.length;
  if(!ordinary)await page.evaluate(on=>{
   const set=(window as any).__uw4Slice?.daotSetMineRockProof;
   if(typeof set!=='function')throw new Error('loopback-only mine presentation proof hook unavailable');
   set(on);
  },on);
  let previous='',streak=0;
  const samples=8;
  await expect.poll(async()=>{
   await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
   const x=await read();
   const atBed=x?.domain===bed.domainId&&x.rev===1&&x.sessionId!=null&&x.status==='connected'&&x.ready&&x.pose.grounded&&!x.cover&&!x.locked&&!x.receipt&&!x.trip&&
    x.owner==='mounted'&&x.bed?.id.startsWith('original-first-bed:')&&x.source&&x.candidate===on&&x.source.visible!==on;
   const liveRig=matchLiveRig(x,rigHost);
   const settled=atBed&&x.streamedDomain===bed.domainId&&x.worldGroundReady&&!x.pendingWorkset&&
    x.neighbors.every((v:any)=>v.state==='mounted')&&x.gallery.length===3&&liveRig;
   const signature=settled?JSON.stringify({phase:liveRig.phaseName,day:liveRig.dayIndex,dawn:liveRig.dawnEpoch,
    weatherSince:liveRig.weatherSince,scope:x.scope,neighbors:x.neighbors,
    camera:x.camera,bed:x.bed,candidate:x.candidate}):'';
   streak=signature?(signature===previous?streak+1:1):0;previous=signature;
   evidence.stability[name]={streak,samples,atBed:!!atBed,scope:x?.scope,neighbors:x?.neighbors,
    pendingWorkset:x?.pendingWorkset,locked:x?.locked,receipt:x?.receipt,trip:x?.trip,sessionId:x?.sessionId,
    lighting:x?.lighting,rawKey:x?.rawKey,env:x?.env,liveRig};
   return streak;
  },{timeout:50000,intervals:[70],message:'eight real settled mine samples, complete first-bed workset and clock-authenticated production rig'}).toBe(samples);
  const x=await read();
  if(!x?.source)throw new Error('mine rock source disappeared before settled capture');
  expect(x.gallery.map((d:any)=>d.count).sort((a:number,b:number)=>a-b)).toEqual([3,10,23]);
  expect(x.gallery.some((d:any)=>d.visible),'actual camera sees the authored frame draw').toBe(true);
  expect(x.locked).toBe(false);
  expect(x.receipt).toBeNull();
  expect(x.trip).toBeNull();
  const liveRig=matchLiveRig(x,rigHost);
  evidence.arms[name]={...x,liveRig};
  expect(liveRig,'pre-capture measured ambient and directional key must match the current real mine rig').not.toBeNull();
  expect((await context.cookies()).find(c=>c.name==='unwritten_guest_v1')?.value).toBe(cookie.split('=')[1]);
  expect(Math.hypot(x.pose.east-bed.east,x.pose.north-bed.north,x.pose.height-bed.height)).toBeLessThan(.035);
  expect(Math.abs(x.pose.yaw-1.7784131865189075)).toBeLessThan(.002);
  expect(x.camera?.fov).toBe(58);
  expect(x.camera?.matrix?.[13]).toBeCloseTo(bed.height+1.6,3);
  expect(x.canvas).toEqual([1280,800,1]);
  expect(x.source.meshVertices).toBe(50646);expect(x.source.indexed).toBe(true);expect(x.source.count).toBe(50586);
  expect(x.actualDraws).toHaveLength(on?3:0);
  if(on){
   expect(x.actualDraws.every((m:any)=>m.enabled&&m.visible&&m.texture)).toBe(true);
   expect(x.actualDraws.some((m:any)=>m.inFrame)).toBe(true);
   expect(x.actualDraws.reduce((count:number,m:any)=>count+m.count,0)).toBe(50586);
   expect(ordinary?responses.length:responses.length-before).toBe(1);
   const response=responses.at(-1)!;
   expect(response.status()).toBe(200);
   const bytes=await response.body();
   expect(bytes.byteLength).toBe(pin.bytes);
   expect(createHash('sha256').update(bytes).digest('hex')).toBe(pin.sha256);
   evidence.candidate={bytes:bytes.byteLength,sha256:pin.sha256};
  }else expect(responses.length).toBe(before);
  await page.screenshot({path:resolve(dir,'first-bed-rock-'+name+'.png')});
  return {...x,source:x.source,liveRig:liveRig!};
 }
 try{
  // Never reload a mine guest between arms: that can issue an authentic
  // reconnect-fire receipt, lock walking and disable the synchronized rig.
  await page.goto(ordinary?'/?backend=webgl2':'/?backend=webgl2&daotMineRock=proof',{waitUntil:'domcontentloaded'});
  if(ordinary){
   await shot('ordinary',true);
   expect(await page.evaluate(()=>typeof (window as any).__uw4Slice?.daotSetMineRockProof)).toBe('undefined');
   expect(evidence.http).toEqual([]);expect(evidence.errors).toEqual([]);
   return;
  }
  await expect.poll(()=>page.evaluate(()=>typeof (window as any).__uw4Slice?.daotSetMineRockProof),
   {timeout:45000,message:'dedicated loopback mine presentation proof hook'}).toBe('function');
  const stock=await shot('stock',false),candidate=await shot('candidate',true),restored=await shot('restored',false);
  expect(stock.sessionId).not.toBeNull();
  for(const other of [candidate,restored]){
   expect(other.sessionId).toBe(stock.sessionId);
   expect(other.navEpoch).toBe(stock.navEpoch);
   expect(other.pose).toEqual(stock.pose);expect(other.bed).toEqual(stock.bed);
   expect(other.source.matrix).toEqual(stock.source.matrix);
   expect(other.source.indexed).toBe(stock.source.indexed);expect(other.source.count).toBe(stock.source.count);
   expect(other.lighting.fogColor).toEqual(stock.lighting.fogColor);
   expect(other.liveRig.dawnEpoch).toBe(stock.liveRig.dawnEpoch);
   expect(other.liveRig.dayIndex).toBe(stock.liveRig.dayIndex);
   expect(other.liveRig.phaseName).toBe(stock.liveRig.phaseName);
   expect(other.liveRig.weatherSince).toBe(stock.liveRig.weatherSince);
   expect(Math.abs(other.liveRig.at-stock.liveRig.at),'comparable close-time capture, in addition to per-arm exact rig match').toBeLessThan(15000);
   expect(other.scope).toEqual(stock.scope);expect(other.neighbors).toEqual(stock.neighbors);
   expect(other.canvas).toEqual(stock.canvas);
   expect(other.camera).toEqual(stock.camera);
  }
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
  evidence.result='PASS';
 }finally{
  evidence.final=await read().catch(()=>null);
  await writeFile(resolve(dir,'first-bed-rock.json'),JSON.stringify(evidence,null,2));
 }
}
