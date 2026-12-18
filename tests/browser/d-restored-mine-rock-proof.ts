import {expect,type BrowserContext,type Page,type Response} from '@playwright/test';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalMineProductionRockPin as pin} from '../../src/shared/original-mine-production-rock-pin';
import {firstFallBed as bed} from '../../src/client/engine/world/first-fall-landing';

/** First-bed camera diagnostic only. Fresh isolated ledger seed; no natural
 * descent, fake support, clock patch, or authority granted. One browser tab,
 * one cookie and one actual 4.0 host, with the production flag off/on/off. */
export async function runRestoredMineRockProof(page:Page,context:BrowserContext){
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);
 await mkdir(dir,{recursive:true});
 const cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await page.setViewportSize({width:1280,height:800});
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,
  url:process.env.JA02_BASE_URL!,httpOnly:true,sameSite:'Lax'}]);
 const evidence:any={fixture:true,naturalRoute:false,clockControl:'same live server; require row-for-row identical settled render light signature',errors:[],http:[],arms:{},stability:{}};
 const responses:Response[]=[];
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('response',r=>{
  const url=new URL(r.url());
  if(url.pathname===pin.uri)responses.push(r);
  if(r.status()>=400&&!url.pathname.endsWith('/favicon.ico'))evidence.http.push({status:r.status(),path:url.pathname});
 });
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const p=s.sim.pose,d=s.presence.currentDomain,app=s.host.app,scene=app.scene,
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
  const rawKey={enabled:light?.enabled??null,power:light?.light?.intensity??null,
   color:rgb(light?.light?.color),transform:vec(light?.getEulerAngles())};
  return {domain:d,rev:s.presence.domainRevisionValue,principal:!!s.presence.id,
   status:s.presence.currentStatus,clock:s.presence.townEnvironment?.epochMs??null,
   // A disabled key is not submitted to rendering. Its raw stored settings
   // remain in evidence, but its actual contribution is explicitly zero.
   lighting:{ambient:rgb(scene.ambientLight),fog:scene.fog?.type??null,fogColor:rgb(scene.fog?.color),exposure:scene.exposure,
    key:rawKey.enabled===false?{enabled:false}:rawKey},
   rawKey,scope:scope?{roomId:scope.roomId??null,layerId:scope.layerId??null}:null,
   pendingWorkset:!!s.domainWorksets.pending,streamedDomain:s.streamedDomain,worldGroundReady:s.worldGroundReady===true,
   neighbors:['original-first-fall-bed-r1','original-lower-return-mine-cut','original-lower-return-receiving-room','original-mine-camp-recovery-r1']
    .map(id=>({id,state:s.loader.getSlot(id)?.state??null})),
   pose:{...p},join:s.restoreJoin??null,cover:!document.getElementById('loading-cover')?.hidden,
   locked:s.presence.legacyTransportLocked,bed:hit?{id:hit.canonicalId,height:hit.topH}:null,
   ready:s.loader.hasTraversableChunkAt(d,p.east,p.north,p.height+.12),owner:mine?.state,
   source:shell?{visible:shell.m.visible,inFrame:!!shell.m.visibleThisFrame,indexed:!!shell.m.mesh.primitive[0].indexed,
    count:shell.m.mesh.primitive[0].count,meshVertices:shell.m.mesh.vertexBuffer.numVertices,matrix:Array.from(shell.r.entity.getWorldTransform().data)}:null,
   candidate:!!candidate?.enabled,actualDraws:candidateDraws,canvas:[app.graphicsDevice.width,app.graphicsDevice.height,window.devicePixelRatio],
   camera:camera?.camera?{matrix:Array.from(camera.getWorldTransform().data),fov:camera.camera.fov,near:camera.camera.nearClip,far:camera.camera.farClip}:null};
 });
 async function shot(name:string,on:boolean){
  const before=responses.length;
  // The read-only browser hooks exist without the diagnostic overlay.
  await page.goto('/?backend=webgl2'+(on?'&daotMineRock=on':''),{waitUntil:'domcontentloaded'});
  let previous='',streak=0;
  const samples=8;
  await expect.poll(async()=>{
   await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
   const x=await read();
   const atBed=x?.domain===bed.domainId&&x.rev===1&&x.status==='connected'&&x.ready&&x.pose.grounded&&!x.cover&&
    x.owner==='mounted'&&x.bed?.id.startsWith('original-first-bed:')&&x.source&&x.candidate===on&&x.source.visible!==on;
   const settled=atBed&&x.streamedDomain===bed.domainId&&x.worldGroundReady&&!x.pendingWorkset&&
    x.neighbors.every((v:any)=>v.state==='mounted')&&
    x.lighting.key.enabled===false&&x.lighting.fog==='none'&&x.lighting.exposure===1&&
    x.lighting.ambient?.every((v:number,i:number)=>v===[.22,.24,.28][i]);
   const signature=settled?JSON.stringify({lighting:x.lighting,scope:x.scope,neighbors:x.neighbors,
    camera:x.camera,bed:x.bed,candidate:x.candidate}):'';
   streak=signature?(signature===previous?streak+1:1):0;previous=signature;
   evidence.stability[name]={streak,samples,atBed:!!atBed,scope:x?.scope,neighbors:x?.neighbors,
    pendingWorkset:x?.pendingWorkset,lighting:x?.lighting,rawKey:x?.rawKey};
   return streak;
  },{timeout:50000,intervals:[70],message:'eight real settled mine samples, complete first-bed workset and unmodified dark rig'}).toBe(samples);
  const x=await read();
  if(!x?.source)throw Error('original R1 render owner missing after settling');
  evidence.arms[name]=x;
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
   expect(responses.length-before).toBe(1);
   const response=responses.at(-1)!;
   expect(response.status()).toBe(200);
   const bytes=await response.body();
   expect(bytes.byteLength).toBe(pin.bytes);
   expect(createHash('sha256').update(bytes).digest('hex')).toBe(pin.sha256);
   evidence.candidate={bytes:bytes.byteLength,sha256:pin.sha256};
  }else expect(responses.length).toBe(before);
  await page.screenshot({path:resolve(dir,'first-bed-rock-'+name+'.png')});
  return {...x,source:x.source};
 }
 try{
  const stock=await shot('stock',false),candidate=await shot('candidate',true),restored=await shot('restored',false);
  for(const other of [candidate,restored]){
   expect(other.pose).toEqual(stock.pose);expect(other.bed).toEqual(stock.bed);
   expect(other.source.matrix).toEqual(stock.source.matrix);
   expect(other.source.indexed).toBe(stock.source.indexed);expect(other.source.count).toBe(stock.source.count);
   expect(other.lighting).toEqual(stock.lighting);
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
