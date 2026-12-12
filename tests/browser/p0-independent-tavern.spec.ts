import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('original textured tavern wins the same authored frame without duplicate raw draws',async({page})=>{
 test.setTimeout(90000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 await page.setViewportSize({width:1280,height:720});
 await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
 const evidence:any={arms:[],errors:[]};
 page.on('pageerror',e=>evidence.errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))evidence.errors.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
 const base='uw.town.town-core.tavern-captured.01.i01',raw='uw.town.town-street.original-town-walk.01.i01.node-51';
 try{
  await expect.poll(()=>page.evaluate(([base,raw])=>{
   const s=(window as any).__uw4Slice;
   return !!(s?.host.app.root.findByName(base)&&s.host.app.root.findByName(raw)&&document.getElementById('loading-cover')?.hidden);
  },[base,raw]),{timeout:45000}).toBe(true);
  for(const pose of ['outside','interior'])for(const mode of ['fixed','both','restored']){
   const row=await page.evaluate(async ({base,raw,pose,mode})=>{
    const g=window as any,s=g.__uw4Slice,app=s.host.app,cam=app.root.findComponents('camera').find((c:any)=>c.enabled);
    if(g.__p0TavernReview)app.off('prerender',g.__p0TavernReview);
    const textured=app.root.findByName(base),fallback=app.root.findByName(raw),capture=textured.findByName('b-legacy-capture');
    const sibling=capture.children.filter((child:any)=>child.name!=='tavern');
    g.__p0TavernReview=()=>{
     if(pose==='outside'){cam.entity.setPosition(159,18,-246);cam.entity.lookAt(159,20,-230);}
     else {cam.entity.setPosition(159,17.6,-228);cam.entity.lookAt(157,17.6,-233);}
     if(mode==='both'){fallback.enabled=true;for(const c of sibling)c.enabled=true;}
     else {for(const c of sibling)c.enabled=false;}
    };
    app.on('prerender',g.__p0TavernReview);
    await new Promise<void>(done=>app.once('frameend',()=>done()));
    const culled=app.scene.layers.getLayerByName('World')?.getCulledInstances(cam.camera);
    const drawn=(id:string)=>[...(culled?.opaque??[]),...(culled?.transparent??[])].filter((draw:any)=>{
     for(let p=draw.node;p;p=p.parent)if(p.name===id)return true;return false;
    }).length;
    const leases=s.loader.getSlot('town-core-tavern-captured').mounted;
    return {pose,mode,phase:s.townEnvironment?.phase,player:s.sim.pose,colliders:leases.colliders.length,
      captureDraws:drawn(base),rawDraws:drawn(raw),rawEnabled:fallback.enabled,detachedEnabled:sibling.filter((x:any)=>x.enabled).length};
   },{base,raw,pose,mode});
   evidence.arms.push(row);
   await page.locator('#app-canvas').screenshot({path:resolve(dir,'tavern-'+pose+'-'+mode+'.png')});
   expect(row.colliders).toBeGreaterThan(0);
   expect(row.captureDraws).toBeGreaterThan(0);
   if(mode==='both'){expect(row.rawDraws).toBeGreaterThan(0);expect(row.detachedEnabled).toBeGreaterThan(0);}
   else expect(row).toMatchObject({rawEnabled:false,rawDraws:0,detachedEnabled:0});
  }
  expect(evidence.errors).toEqual([]);
 }finally{
  await writeFile(resolve(dir,'tavern-draw-closure.json'),JSON.stringify(evidence,null,2));
 }
});
