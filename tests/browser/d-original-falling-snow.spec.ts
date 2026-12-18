import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('original snowfall submits one real linked draw and hides without changing physics',async({page})=>{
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
  // Query the actual linked shader and actual submitted draw. Manually
  // invoking app.render() does not run the host's presentation pass, so
  // don't infer anything from its unreadable default framebuffer.
  evidence.gpu=await page.evaluate(async()=>{
   const s=(window as any).__uw4Slice,app=s.host.app,gl=app.graphicsDevice.gl as WebGL2RenderingContext|undefined;
   const n=app.root.findByName('original-town-falling-snow');
   const count=n?.findComponents('render')[0]?.meshInstances?.[0]?.mesh.primitive[0].count;
   if(!gl||!n||!count)throw Error('actual WebGL2 snow geometry unavailable');
   const original=gl.drawElements,draws:number[]=[];let current=0;
   gl.drawElements=function(...args:Parameters<WebGL2RenderingContext['drawElements']>){
    if(args[0]===gl.TRIANGLES&&args[1]===count){
     const p=gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram|null;
     if(p&&gl.getUniformLocation(p,'snowClock')!==null)current++;
    }
    return original.apply(gl,args);
   };
   const frames=(enabled:boolean)=>new Promise<number[]>(resolve=>{
    n.enabled=enabled;current=0;let total=0;
    const record=()=>{draws.push(current);current=0;if(++total<3)return;app.off('frameend',record);resolve(draws.splice(0));};
    app.on('frameend',record);
   });
   try{
    const on=await frames(true),off=await frames(false),returned=await frames(true);
    return {on,off,returned,indices:count,flakes:count/6,glError:gl.getError()};
   }finally{gl.drawElements=original;n.enabled=true;}
  });
  expect(evidence.gpu.on).toEqual([1,1,1]);
  expect(evidence.gpu.off).toEqual([0,0,0]);
  expect(evidence.gpu.returned).toEqual([1,1,1]);
  expect(evidence.gpu.glError).toBe(0);
  evidence.end=await read();
  expect(evidence.end.pose).toEqual(evidence.active.pose);
  expect(evidence.console.filter((s:string)=>/shader|compile|link|wgsl/i.test(s))).toEqual([]);
  expect(evidence.errors).toEqual([]);expect(evidence.http).toEqual([]);
 }finally{await writeFile(resolve(dir,'original-falling-snow.json'),JSON.stringify(evidence,null,2));}
});

