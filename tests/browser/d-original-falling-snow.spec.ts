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
 const waitFrame=()=>page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const visible=async(on:boolean)=>{
  await page.evaluate(on=>{
   const n=(window as any).__uw4Slice.host.app.root.findByName('original-town-falling-snow');
   if(!n)throw Error('original snowfall owner absent');n.enabled=on;
  },on);
  await waitFrame();
 };
 try{
  await page.setViewportSize({width:1280,height:800});
  const backend=process.env.UW4_LIGHTING_BACKEND==='webgpu'?'webgpu':'webgl2';
  await page.goto('/?backend='+backend+'&prewarm=off',{waitUntil:'domcontentloaded'});
  await expect.poll(async()=>{const a=await read();return !!(a?.ready&&a.domain==='town'&&a.pose.grounded&&a.weather&&a.flakes>0);},{timeout:55000}).toBe(true);
  evidence.active=await read();expect(evidence.active.backend).toBe(backend);
  expect(evidence.active.flakes).toBeLessThanOrEqual(3160);
  const canvas=page.locator('#app-canvas');
  const on=await canvas.screenshot({path:resolve(dir,'original-town-snow-client.png')});
  await visible(false);
  const off=await canvas.screenshot({path:resolve(dir,'original-town-snow-control.png')});
  // Comparison is at the same viewer foot/video modes. Count just bright
  // small-particle changes away from the UI and large cloud/mesh boundaries.
  evidence.pixels=await page.evaluate(async([on,off])=>{
   const read=async(s:string)=>{const img=new Image();img.src='data:image/png;base64,'+s;await img.decode();
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);return ctx.getImageData(0,0,c.width,c.height);
   };
   const [a,b]=await Promise.all([read(on!),read(off!)]);let bright=0,dark=0;
   for(let y=70;y<Math.min(520,a.height-20);y++)for(let x=25;x<a.width-25;x++){
    const i=(y*a.width+x)*4;
    const diff=(a.data[i]!-b.data[i]!)+(a.data[i+1]!-b.data[i+1]!)+(a.data[i+2]!-b.data[i+2]!);
    if(diff>60)bright++;if(diff< -60)dark++;
   }
   return {bright,dark};
  },[on.toString('base64'),off.toString('base64')]);
  expect(evidence.pixels.bright-evidence.pixels.dark).toBeGreaterThan(120);
  await visible(true);
  evidence.end=await read();
  expect(evidence.end.pose).toEqual(evidence.active.pose);
  expect(evidence.console.filter((s:string)=>/shader|compile|link|wgsl/i.test(s))).toEqual([]);
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{await writeFile(resolve(dir,'original-falling-snow.json'),JSON.stringify(evidence,null,2));}
});

