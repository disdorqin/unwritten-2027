import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {installCraterTimeline} from './crater-timeline';
import {mixTownSkyColor,townNightWeatherAt} from '../../src/shared/town-night-weather-cycle';

test('ordinary crater return draws the original packed normal and RGB data without stripes',async({page,context})=>{
 test.setTimeout(150000);
 const evidence=resolve(process.env.JA02_EVIDENCE_DIR!);
 const origin=new URL(process.env.JA02_BASE_URL!),cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(origin.hostname).toBe('127.0.0.1');
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:origin.origin,httpOnly:true,sameSite:'Lax'}]);
 const errors:string[]=[],http:string[]=[],resources:string[]=[];
 let observation:unknown,cloudObservation:unknown,skyObservation:unknown,turnObservation:unknown;
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{const u=new URL(r.url());if(r.status()>=400&&!u.pathname.endsWith('/favicon.ico'))http.push(r.status()+' '+u.pathname);if(/q1-crater|workshop-split/.test(u.pathname)&&u.pathname.endsWith('.glb'))resources.push(u.pathname);});
 await page.setViewportSize({width:1280,height:800});
 const clouds=process.env.UW4_CRATER_ORIGINAL_CLOUDS==='1';
 const nativeTurn=process.env.UW4_CRATER_NATIVE_TURN==='1';
 const traceTurn=nativeTurn&&process.env.UW4_CRATER_NATIVE_TURN_TRACE==='1';
 if(traceTurn)await page.addInitScript(installCraterTimeline,50);
 if(clouds||nativeTurn)await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
 const prewarm=nativeTurn?process.env.UW4_CRATER_NATIVE_TURN_PREWARM??'off':'off';
 const url='/?backend=webgl2'+(prewarm==='default'?'':'&prewarm='+prewarm);
 await page.goto(url,{waitUntil:'domcontentloaded'});
 if(nativeTurn){
  await expect.poll(()=>page.evaluate(()=>{
   const s=(window as any).__uw4Slice;
   return s?.presence.currentDomain==='west'&&s.worldGroundReady&&s.startupViewGate==='released'
    &&s.sim.pose.grounded&&(s.sampler.latestFrame?.draws??0)>0;
  }),{timeout:55000}).toBe(true);
  await page.locator('#app-canvas').click({position:{x:640,y:400}});
  const mark=()=>page.evaluate(()=>{
   const w=window as any,app=w.__uw4Slice.host.app;
   if(w.__reviewTurnObserver)app.off('frameend',w.__reviewTurnObserver);
   const read=()=>w.__uw4Slice.sim.pose.yaw,active={last:read(),rotation:0};
   w.__reviewTurn=active;
   w.__reviewTurnObserver=()=>{const y=read();active.rotation+=Math.atan2(Math.sin(y-active.last),Math.cos(y-active.last));active.last=y;};
   app.on('frameend',w.__reviewTurnObserver);w.__uw4Perf.reset();return performance.now();
  });
  const measure=()=>page.evaluate(()=>{
   const w=window as any,s=w.__uw4Slice;
   s.host.app.off('frameend',w.__reviewTurnObserver);delete w.__reviewTurnObserver;
   const endMs=performance.now();
   const startup=s.startupPrewarm;
   return {endMs,rotation:w.__reviewTurn.rotation,pose:s.sim.pose,domain:s.presence.currentDomain,
    warmup:startup?{status:startup.status,steps:startup.steps,wallMs:startup.wallMs,error:startup.error}:null,perf:w.__uw4Perf.summary()};
  });
  const turn=async()=>{
   const startMs=await mark();
   for(let i=0;i<7;i++){
    await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(191,400,{steps:8});await page.mouse.up();
    await page.waitForTimeout(50);
   }
   await page.waitForTimeout(1000);
   const result=await measure();
   expect(result.domain).toBe('west');expect(result.pose.grounded).toBe(true);
   expect(Math.abs(result.rotation)).toBeGreaterThan(6.1);
   expect(result.perf.q2.frame.active.frames).toBeGreaterThan(24);
   return {startMs,...result};
  };
  const first=await turn(),repeat=await turn();
  const startMs=await mark();await page.waitForTimeout(3500);const idle={startMs,...await measure()};
  const attribution=traceTurn?await page.evaluate(()=>(window as any).__craterTimeline?.finish()):undefined;
  turnObservation={scope:'Real desktop input at a previously accepted crater foot; not mobile hardware. No screenshots or probing inside sampling windows; all frame tails retained.',prewarm,first,repeat,idle,attribution};
  await writeFile(resolve(evidence,'crater-native-turn.json'),JSON.stringify(turnObservation,null,2));
 }
 const collect=()=>page.evaluate(async()=>{
  const s=(window as any).__uw4Slice;
  if(!s||s.presence.currentDomain!=='west'||s.startupViewGate!=='released'||!s.worldGroundReady||!s.sim.pose.grounded)return;
  const ids=s.loader.report().chunks.map((c:any)=>c.chunkId).filter((id:string)=>id.includes('crater'));
  const mounts=ids.map((id:string)=>s.loader.getSlot(id)?.mounted).filter(Boolean);
  const items=mounts.flatMap((m:any)=>m.loads.map((x:any)=>({mount:m,key:x.key})));
  const candidates=items.filter((x:any)=>/(?:q1-crater\.|split-)-?\d+\.-?\d+\.lod[0-2]\.glb(?:[?#]|$)/.test(x.key?.uri));
  const item=candidates.find((x:any)=>/(?:q1-crater\.|split-)0\.-1\.lod/.test(x.key.uri))??candidates[0];
  (window as any).__craterColourObservation={domain:s.presence.currentDomain,pose:s.sim.pose,items:items.map((x:any)=>x.key?.uri)};
  if(!item)return;
  const mounted=item.mount;
  const raw=new Uint8Array(await (await fetch(item.key.uri)).arrayBuffer()),v=new DataView(raw.buffer);
  const length=v.getUint32(12,true);
  const gltf=JSON.parse(new TextDecoder().decode(raw.subarray(20,length+20))),a=gltf.meshes[0].primitives[0].attributes;
  const n=gltf.accessors[a.POSITION].count;
  const mesh=mounted.roots.flatMap((r:any)=>r.findComponents('render'))
   .flatMap((r:any)=>r.meshInstances).map((m:any)=>m.mesh)
   .find((m:any)=>m?.vertexBuffer?.numVertices===n&&m.vertexBuffer.format.elements.some((e:any)=>e.name==='NORMAL')&&m.vertexBuffer.format.elements.some((e:any)=>e.name==='COLOR'));
  const buffer=mesh?.vertexBuffer;
  Object.assign((window as any).__craterColourObservation,{uri:item.key.uri,verts:n,
   rooted:mounted.roots.map((root:any)=>({name:root.name,verts:root.findComponents('render').flatMap((r:any)=>r.meshInstances.map((m:any)=>m.mesh?.vertexBuffer?.numVertices))}))});
  if(!buffer)return;
  const gpuRaw=buffer.lock(),actual=ArrayBuffer.isView(gpuRaw)?
   new Uint8Array(gpuRaw.buffer,gpuRaw.byteOffset,gpuRaw.byteLength):new Uint8Array(gpuRaw);
  const results=[];
  for(const [semantic,key] of [['NORMAL','NORMAL'],['COLOR','COLOR_0']]){
   const source=gltf.accessors[a[key!]],view=gltf.bufferViews[source.bufferView],
    element=buffer.format.elements.find((e:any)=>e.name===semantic);
   const step=view.byteStride??3,start=length+28+(view.byteOffset??0)+(source.byteOffset??0);
   let bad=0,sampled=0;
   for(let i=0;i<n;i+=Math.max(1,Math.floor(n/1600))){
    const local=element.offset+i*element.stride,at=start+i*step;
    if(actual[local]!==raw[at]||actual[local+1]!==raw[at+1]||actual[local+2]!==raw[at+2])bad++;
    sampled++;
   }
   results.push({semantic,sampled,bad,normalized:element.normalize});
  }
  const pos=gltf.accessors[a.POSITION],pv=gltf.bufferViews[pos.bufferView],elem=buffer.format.elements.find((e:any)=>e.name==='POSITION');
  const sourcePos=length+28+(pv.byteOffset??0)+(pos.byteOffset??0),gpuPos=new DataView(actual.buffer,actual.byteOffset,actual.byteLength);
  const ind=gltf.accessors[gltf.meshes[0].primitives[0].indices],iv=gltf.bufferViews[ind.bufferView],ib=mesh.indexBuffer[0],indices=ib.lock();
  const gpuInd=ArrayBuffer.isView(indices)?new DataView(indices.buffer,indices.byteOffset,indices.byteLength):new DataView(indices);
  if(ind.componentType!==5125||gpuInd.byteLength!==ind.count*4)throw Error('unexpected crater index layout: '+gpuInd.byteLength);
  let positionDiff=0,indexDiff=0,prefix=0;
  for(let i=0;i<n;i+=Math.max(1,Math.floor(n/1700))){
   for(let k=0;k<3;k++)if(gpuPos.getUint32(elem.offset+i*elem.stride+k*4,true)!==v.getUint32(sourcePos+i*(pv.byteStride??12)+k*4,true))positionDiff++;
   prefix++;
  }
  const indexByte=length+28+(iv.byteOffset??0)+(ind.byteOffset??0);
  for(let i=0;i<ind.count;i++)if(v.getUint32(indexByte+i*4,true)!==gpuInd.getUint32(i*4,true))indexDiff++;
  return {uri:item.key.uri,results,vertices:n,geometry:{positionDiff,indexDiff,positionSamples:prefix,indexCount:ind.count},pose:s.sim.pose,roots:mounted.roots.length};
 });
 let receipt:Awaited<ReturnType<typeof collect>>;
 try{
  await expect.poll(async()=>{receipt=await collect();return !!receipt;},{timeout:36000}).toBe(true);
  expect(receipt!.results.every(x=>x.sampled>200&&x.bad===0&&x.normalized)).toBe(true);
  expect(receipt!.geometry).toMatchObject({positionDiff:0,indexDiff:0});
  // The foot and first tile can be ready while the visible crater wall is
  // still being streamed. Wait for the real neighbouring owners for the photo.
  await expect.poll(()=>page.evaluate(()=>{
   const s=(window as any).__uw4Slice;
   return ['0:-1','0:0','-1:-1'].every(cell=>
    !!s.loader.getSlot('original-west/q1-crater/'+cell)?.mounted?.roots.length);
  }),{timeout:45000}).toBe(true);
  await expect.poll(()=>page.evaluate(()=>{
   const root=(window as any).__uw4Slice.host.app.root;
   return ['0:-1','0:0'].every(cell=>!!root.findByName('original-crater-floor-materials:original-west/q1-crater/'+cell)?.findByName('original-crater-floor:amber'));
  }),{timeout:15000}).toBe(true);
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  expect(errors).toEqual([]);expect(http).toEqual([]);
  // Isolate projected-shadow acne from remaining triangles. Change only the
  // throwaway local renderer, never the game defaults or an authority field.
  await mkdir(evidence,{recursive:true});
  const toggle=(disable:boolean)=>page.evaluate(disable=>{
   const win=window as any,root=win.__uw4Slice.host.app.root;
   if(disable){win.__craterShadowAudit=root.findComponents('light').filter((l:any)=>l.castShadows);win.__craterShadowAuditCount=win.__craterShadowAudit.length;for(const l of win.__craterShadowAudit)l.castShadows=false;}
   else{for(const l of win.__craterShadowAudit??[])l.castShadows=true;delete win.__craterShadowAudit;}
   return new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
  },disable);
  await toggle(true);try{await page.screenshot({path:resolve(evidence,'crater-original-attributes-no-shadows.png')});}finally{await toggle(false);}
  if(clouds){
   // Preserve the actual accepted foot. Ordinary mouse input looks from the
   // live crater at the original smelter rather than altering the camera rig.
   const aim=()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice,p=s.sim.pose,dx=-160-p.east,dn=107-p.north,dy=74-p.height-1.65;
    const y=Math.atan2(dx,dn)-p.yaw;
    return {yaw:Math.atan2(Math.sin(y),Math.cos(y)),pitch:Math.atan2(dy,Math.hypot(dx,dn))-p.pitch};
   });
   await page.locator('#app-canvas').click({position:{x:640,y:400}});
   for(let i=0;i<8;i++){
    const d=await aim();if(Math.abs(d.yaw)<.02&&Math.abs(d.pitch)<.02)break;
    await page.mouse.move(640,400);await page.mouse.down();
    await page.mouse.move(640+Math.max(-440,Math.min(440,Math.round(-d.yaw/.002))),
     400+Math.max(-325,Math.min(325,Math.round(d.pitch/.002))),{steps:4});await page.mouse.up();
   }
   const cloudsRendered=()=>page.evaluate(()=>{
    const s=(window as any).__uw4Slice,root=s.host.app.root.findByName('original-town-sky-clouds');
    return {visible:!!root?.enabled,domain:s.presence.currentDomain,pose:s.sim.pose,
     batches:root?.children.filter((e:any)=>e.enabled).length??0};
   });
   await expect.poll(cloudsRendered,{timeout:8500}).toMatchObject({visible:true,domain:'west',batches:2});
   const img=async(name:string)=>page.locator('#app-canvas').screenshot({path:resolve(evidence,name+'.png')});
   if(process.env.UW4_EXPECT_CRATER_SKY==='1'){
    const view=()=>page.evaluate(()=>{
     const s=(window as any).__uw4Slice,c=s.camera.camera.clearColor,f=s.host.app.scene.fog;
     const hex=(x:{r:number;g:number;b:number})=>Math.round(x.r*255)*65536+Math.round(x.g*255)*256+Math.round(x.b*255);
     return {sky:hex(c),fog:hex(f.color),near:f.start,far:f.end,env:s.presence.townEnvironment,pose:s.sim.pose};
    });
    await expect.poll(async()=>{
     const real=await view();if(!real.env?.weather||!Number.isFinite(real.env.dawnEpoch))return false;
     const source=townNightWeatherAt(real.env.epochMs,real.env.dawnEpoch);
     const channel=(a:number,b:number)=>Math.max(...[0,8,16].map(n=>Math.abs((a>>n&255)-(b>>n&255))));
     const fits=[0,...Array.from({length:51},(_,i)=>(35+i)/100)].map(t=>({t,
      sky:mixTownSkyColor(source.skyColor,0xd8e2e9,t),fog:mixTownSkyColor(source.fogColor,0xd8e2e9,t)}));
     const match=fits.find(x=>channel(real.sky,x.sky)<=2&&channel(real.fog,x.fog)<=2);
     skyObservation={actual:{sky:real.sky,fog:real.fog,near:real.near,far:real.far},
      original:{sky:source.skyColor,fog:source.fogColor},phase:source.phaseName,daylight:source.daylight,match};
     return source.daylight&&!!match&&real.near>=0&&real.far>real.near;
    },{timeout:8000}).toBe(true);
   }
   const live=await img('original-crater-smoke-live');
   const set=async(on:boolean)=>page.evaluate(on=>{
    const s=(window as any).__uw4Slice,root=s.host.app.root.findByName('original-town-sky-clouds');
    // Mask only this local visual batch on prerender, after the live update.
    const w=window as any;if(w.__craterCloudMask)s.host.app.off('prerender',w.__craterCloudMask);
    w.__craterCloudMask=on?undefined:()=>{root.enabled=false;};
    if(w.__craterCloudMask)s.host.app.on('prerender',w.__craterCloudMask);
    return new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
   },on);
   let hidden:Buffer;
   await set(false);try{hidden=await img('original-crater-smoke-masked');}finally{await set(true);}
   const pixels=await page.evaluate(async serialized=>{
    async function get(src:string){
     const img=await createImageBitmap(new Blob([Uint8Array.from(atob(src),c=>c.charCodeAt(0))],{type:'image/png'}));
     const canvas=new OffscreenCanvas(img.width,img.height),ctx=canvas.getContext('2d')!;
     ctx.drawImage(img,0,0);img.close();return ctx.getImageData(0,0,canvas.width,canvas.height).data;
    }
    const [a,b]=await Promise.all(serialized.map(get));let changed=0;
    for(let i=0;i<a!.length;i+=4)if(Math.max(Math.abs(a![i]!-b![i]!),Math.abs(a![i+1]!-b![i+1]!),Math.abs(a![i+2]!-b![i+2]!))>7)changed++;
    return changed;
   },[live.toString('base64'),hidden!.toString('base64')]);
   cloudObservation={...(await cloudsRendered()),changedPixels:pixels};expect(pixels).toBeGreaterThan(100);
  }
  if(process.env.UW4_CRATER_WALL_OWNER==='1'){
   // Leave collision and residency alone. Suppress only the single already
   // drawn large mesh of one cell, then restore it before inspecting the next.
   await page.screenshot({path:resolve(evidence,'crater-wall-owner-baseline.png')});
   for(const cell of ['0:-1','0:0','-1:-1']){
    const changed=await page.evaluate(cell=>{
     const w=window as any,s=w.__uw4Slice,slot=s.loader.getSlot('original-west/q1-crater/'+cell);
     const ids=new Set<any>();for(const root of slot?.mounted?.roots??[])for(const c of root.findComponents('render'))for(const m of c.meshInstances){
      if(m.visible&&m.mesh?.vertexBuffer?.numVertices>60000)ids.add(m);
     }
     w.__craterWallOwnerHidden=[...ids];for(const m of ids)m.visible=false;
     return new Promise<number>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(ids.size))));
    },cell);
    try{expect(changed).toBeGreaterThan(0);await page.screenshot({path:resolve(evidence,'crater-wall-owner-without-'+cell.replace(':','_')+'.png')});}
    finally{await page.evaluate(()=>{const w=window as any;for(const m of w.__craterWallOwnerHidden??[])m.visible=true;delete w.__craterWallOwnerHidden;});}
   }
  }
 }finally{
  observation=await page.evaluate(()=>{const x=(window as any).__uw4Slice;
   const map=new Map<string,{count:number;maximum:number}>();
   for(const layer of x?.host.app.scene.layers.layerList??[]){
    const c=layer.getCulledInstances(x.camera.camera.camera);
    for(const m of [...c.opaque,...c.transparent]){
     let node=m.node,root=node;for(let i=0;node?.parent&&i<18;i++,node=node.parent){
      if(!node.name)continue;if(/crater|terrain|ridge|skyline|mine-cut/.test(node.name))root=node;
     }
     const key=layer.name+'/'+(root?.name??'<unnamed>');const row=map.get(key)??{count:0,maximum:0};
     row.count++;row.maximum=Math.max(row.maximum,m.mesh?.vertexBuffer?.numVertices??0);map.set(key,row);
    }
   }
   return {captured:(window as any).__craterColourObservation,pose:x?.sim.pose,domain:x?.presence.currentDomain,gate:x?.startupViewGate,ready:x?.worldGroundReady,log:x?.log.slice(-10),shadowLights:(window as any).__craterShadowAuditCount,visible:[...map].sort((a,b)=>b[1].maximum-a[1].maximum).slice(0,40)};}).catch(()=>null);
  await mkdir(evidence,{recursive:true});
  await page.screenshot({path:resolve(evidence,'crater-original-attributes-live.png')}).catch(()=>{});
  await writeFile(resolve(evidence,'crater-original-attributes-live.json'),JSON.stringify({receipt,observation,cloudObservation,skyObservation,turnObservation,resources,errors,http},null,2));
 }
});
