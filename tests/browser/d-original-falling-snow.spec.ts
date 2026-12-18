import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('original snowfall draws visible pixels over real terrain without replacing its physics',async({page})=>{
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const evidence:any={errors:[],console:[],http:[]};
 page.on('pageerror',e=>evidence.errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')evidence.console.push(m.text().slice(0,700));});
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.http.push(r.status()+' '+r.url());});
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const n=s.host.app.root.findByName('original-town-falling-snow'),mesh=n?.findComponents('render')[0]?.meshInstances?.[0]?.mesh;
  return {ready:s.worldGroundReady&&s.startupViewGate==='released',domain:s.presence.currentDomain,pose:s.sim.pose,
   weather:s.townEnvironment?.fallingSnow,backend:s.host.backend,flakes:n?.enabled?(mesh?.primitive[0]?.count??0)/6:0};
 });
 try{
  await page.setViewportSize({width:1280,height:800});
  const backend=process.env.UW4_LIGHTING_BACKEND==='webgpu'?'webgpu':'webgl2';
  await page.goto('/?backend='+backend+'&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const a=await read();return !!(a?.ready&&a.domain==='town'&&a.pose.grounded&&a.weather&&a.flakes>0);},{timeout:55000}).toBe(true);
  evidence.active=await read();expect(evidence.active.backend).toBe(backend);
  expect(evidence.active.flakes).toBeLessThanOrEqual(3160);
  await page.locator('#app-canvas').screenshot({path:resolve(dir,'original-town-snow-client.png')});
  // Two browser screenshots on adjacent clocks also change streamed trees,
  // distant fog, and cloud motion. Render twice inside one actual app frame,
  // with no simulation or authoritative time advance between ON and OFF.
  evidence.pixels=await page.evaluate(()=>{
   const s=(window as any).__uw4Slice,app=s.host.app,device=app.graphicsDevice;
   const n=app.root.findByName('original-town-falling-snow'),gl=device.gl;
   if(!n||!gl)throw Error('same-frame pixel proof expects the real WebGL2 renderer');
   const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
   const render=(on:boolean)=>{
    n.enabled=on;
    app.render();
    const pixels=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    return pixels;
   };
   try{
    const on=render(true),off=render(false);
    let changed=0,positive=0,negative=0,base=0;
    for(let i=0;i<on.length;i+=4){
     const d=(on[i]!-off[i]!)+(on[i+1]!-off[i+1]!)+(on[i+2]!-off[i+2]!);
     if(Math.abs(d)>34)changed++;
     if(d>34)positive++;
     if(d< -34)negative++;
     if(off[i]!+off[i+1]!+off[i+2]!>120)base++;
    }
    return {changed,positive,negative,base,frame:[w,h],glError:gl.getError()};
   }finally{n.enabled=true;}
  });
  expect(evidence.pixels.base).toBeGreaterThan(30000);
  expect(evidence.pixels.changed).toBeGreaterThan(120);
  expect(evidence.pixels.changed).toBeLessThan(24000);
  expect(evidence.pixels.glError).toBe(0);
  evidence.end=await read();
  expect(evidence.end.pose).toEqual(evidence.active.pose);
  expect(evidence.console.filter((s:string)=>/shader|compile|link|wgsl/i.test(s))).toEqual([]);
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{await writeFile(resolve(dir,'original-falling-snow.json'),JSON.stringify(evidence,null,2));}
});

