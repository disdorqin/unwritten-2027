/** V-line V2 mobile-tier colour review: open the SAME production entry in a
 * simulated phone context with low-tier capability facts, then read the real
 * WebGL2 restored water + terrain vertex colours. The Q2 low tier may scale
 * pixel ratio/LOD/shadows but must not erase the restored 3.x palette. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('low mobile render tier keeps restored water and terrain colours',async({browser})=>{
 test.setTimeout(300000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const ctx=await browser.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true,deviceScaleFactor:3});
 const page=await ctx.newPage();
 const ev:any={errors:[],http:[]};
 page.on('pageerror',e=>ev.errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))ev.http.push(r.status()+' '+r.url())});
 // Force low-tier capability facts without touching the app or authority.
 await ctx.addInitScript(()=>{
  Object.defineProperty(navigator,'deviceMemory',{get:()=>2});
  Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4});
 });
 try{
  await page.goto('/?backend=webgl2&name=V-Mobile-Color-Review',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;if(!s)return false;
   const p=s.sim.pose;return s.loader.hasTraversableChunkAt(s.presence.currentDomain,p.east,p.north,p.height+.12)&&p.grounded&&document.getElementById('loading-cover')!.hidden;}),{timeout:70000}).toBe(true);
  ev.read=await page.evaluate(()=>{const s=(window as any).__uw4Slice,app=s.host.app;
   const perf=(window as any).__uw4Perf.summary();
   const water=app.root.findByName('original-town-river-and-inlet');
   const mi:any=water?.findComponents('render')[0]?.meshInstances?.[0],m:any=mi?.material;
   const root=app.root.findByName('original-town-ground-visual');
   const tile:any=root?.children.find((c:any)=>c.name?.startsWith('canonical-town-terrain:')&&c.render?.meshInstances?.[0]?.mesh);
   const mesh:any=tile?.render?.meshInstances?.[0]?.mesh;
   let mean:number[]|null=null;
   if(mesh){const n=mesh.vertexBuffer.numVertices,c=new Uint8Array(n*4);mesh.getVertexStream('COLOR',c);
    let r=0,g=0,b=0,k=0;const st=Math.max(1,Math.floor(n/256));
    for(let i=0;i<n;i+=st){const j=i*4;r+=c[j]!;g+=c[j+1]!;b+=c[j+2]!;k++}
    mean=[r/k,g/k,b/k].map(x=>+x.toFixed(1));}
   return {mobileQuality:perf.mobileQuality,pixelRatio:app.graphicsDevice.maxPixelRatio,
    water:water&&{enabled:water.enabled,emissive:m?.emissive?[m.emissive.r,m.emissive.g,m.emissive.b].map((x:number)=>+x.toFixed(4)):null,useLighting:m?.useLighting},
    terrainMeanColor:mean,colors:app.root.findComponents('render').flatMap((c:any)=>c.meshInstances??[])
     .filter((mi:any)=>mi.instancingData?.vertexBuffer?.format.hasColor).reduce((r:any,mi:any)=>({groups:r.groups+1,instances:r.instances+mi.instancingData.count}),{groups:0,instances:0})};});
  await page.screenshot({path:resolve(out,'mobile-color.png')});
  expect(ev.read.water?.enabled).toBe(true);
  expect(ev.read.water.emissive.map((x:number)=>Math.round(x*255))).toEqual([49,89,117]);
  expect(ev.read.water.useLighting).toBe(false);
  expect(ev.read.terrainMeanColor).toBeTruthy();
  expect(ev.read.colors.instances).toBeGreaterThan(40000);
  expect(ev.errors).toEqual([]);expect(ev.http).toEqual([]);
 }catch(e){ev.failure=String(e);throw e;}finally{await writeFile(resolve(out,'mobile-color-review.json'),JSON.stringify(ev,null,2));await ctx.close();}
});
