import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('ordinary crater return draws the original packed normal and RGB data without stripes',async({page,context})=>{
 test.setTimeout(150000);
 const evidence=resolve(process.env.JA02_EVIDENCE_DIR!);
 const origin=new URL(process.env.JA02_BASE_URL!),cookie=process.env.UW4_SECOND_SHAFT_TEST_COOKIE!;
 expect(origin.hostname).toBe('127.0.0.1');
 expect(cookie).toMatch(/^unwritten_guest_v1=/);
 await context.addCookies([{name:'unwritten_guest_v1',value:cookie.split('=')[1]!,url:origin.origin,httpOnly:true,sameSite:'Lax'}]);
 const errors:string[]=[],http:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))http.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.setViewportSize({width:1280,height:800});
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
 const collect=()=>page.evaluate(async()=>{
  const s=(window as any).__uw4Slice;
  if(!s||s.presence.currentDomain!=='west'||s.startupViewGate!=='released'||!s.worldGroundReady||!s.sim.pose.grounded)return;
  const slot=s.loader.getSlot('original-west/q1-crater/0:-1'),mounted=slot?.mounted;
  const item=mounted?.loads.find((x:any)=>/q1-crater\.0\.-1\.lod[0-2]\.glb(?:[?#]|$)/.test(x.key?.uri));
  if(!item)return;
  const raw=new Uint8Array(await (await fetch(item.key.uri)).arrayBuffer()),v=new DataView(raw.buffer);
  const length=v.getUint32(12,true);
  const gltf=JSON.parse(new TextDecoder().decode(raw.subarray(20,length+20))),a=gltf.meshes[0].primitives[0].attributes;
  const n=gltf.accessors[a.POSITION].count;
  const buffer=mounted.roots.flatMap((r:any)=>r.findComponents('render'))
   .flatMap((r:any)=>r.meshInstances).map((m:any)=>m.mesh?.vertexBuffer)
   .find((vb:any)=>vb?.numVertices===n&&vb.format.elements.some((e:any)=>e.name==='NORMAL')&&
    vb.format.elements.some((e:any)=>e.name==='COLOR'));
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
  return {uri:item.key.uri,results,vertices:n,pose:s.sim.pose,roots:mounted.roots.length};
 });
 let receipt:Awaited<ReturnType<typeof collect>>;
 await expect.poll(async()=>{receipt=await collect();return !!receipt;},{timeout:71000}).toBe(true);
 await mkdir(evidence,{recursive:true});
 await page.screenshot({path:resolve(evidence,'crater-original-attributes-live.png')});
 await writeFile(resolve(evidence,'crater-original-attributes-live.json'),JSON.stringify({receipt,errors,http},null,2));
 expect(receipt!.results.every(x=>x.sampled>200&&x.bad===0&&x.normalized)).toBe(true);
 expect(errors).toEqual([]);expect(http).toEqual([]);
});
