import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {originalFrontForestPlacements as trees} from '../../src/client/engine/world/original-front-forest-placements';

test('formal front forest: single-owner matched camera', async ({page})=>{
  test.setTimeout(160000);
  const dir=resolve(process.env.JA02_EVIDENCE_DIR!);
  await mkdir(dir,{recursive:true});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.status()+' '+new URL(r.url()).pathname)});
  await page.setViewportSize({width:1280,height:720});
  await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
  const probe=()=>page.evaluate(trees=>{
    const g=window as any,s=g.__uw4Slice;
    if(!s)return null;
    const app=s.host.app,c=app.root.findComponents('camera').find((c:any)=>c.enabled);
    const live=app.root.find((e:any)=>e.name.startsWith('original-front-forest:')&&e.enabled);
    const draw=app.scene.layers.getLayerByName('World').getCulledInstances(c.camera).opaque
      .map((i:any)=>i.node.name).filter((name:string)=>name.startsWith('original-front-forest:'));
    const mounted=s.loader.report().chunks.filter((x:any)=>x.chunkId.startsWith('front-r2/')&&x.state==='mounted').map((x:any)=>x.chunkId);
    const domain=s.presence.currentDomain;
    const counts=trees.map(p=>s.support.bodyBlockingSurfaces({domainId:domain,east:p.east,north:p.north,radius:.27,standH:p.height})
      .filter((o:any)=>o.id.startsWith('original-front-forest:')).length);
    const pos=c.entity.getPosition();
    return {pose:{...s.sim.pose},domain,status:s.presence.currentStatus,cover:!document.getElementById('loading-cover')!.hidden,
      backend:s.host.backend,device:app.graphicsDevice.unmaskedRenderer,phase:s.townEnvironment?.phase,
      camera:[pos.x,pos.y,pos.z],fov:c.fov,draw,mounted,live:live.map((x:any)=>x.name),counts,log:s.log};
  },trees);
  const frames:any[]=[];
  try {
    await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
    await expect.poll(async()=>{const a=await probe();return a?.status==='connected'&&!a.cover&&a.live.some((n:string)=>n.includes('512-398'));},{timeout:90000}).toBe(true);
    for(const mode of ['on','off','return']){
      await page.evaluate(mode=>{
        const g=window as any,app=g.__uw4Slice.host.app,c=app.root.findComponents('camera').find((c:any)=>c.enabled);
        if(g.review)app.off('prerender',g.review);
        g.review=()=>{
          c.entity.setPosition(526,49,-410);c.entity.setEulerAngles(-11,0,0);
          for(const root of app.root.find((e:any)=>e.name==='original-front-forest'))root.enabled=mode!=='off';
        };
        app.on('prerender',g.review);
      },mode);
      await page.waitForTimeout(650);
      await page.locator('#app-canvas').screenshot({path:resolve(dir,'forest-'+mode+'.png')});
      frames.push({mode,...await probe()});
    }
    const [a,b,c]=frames;
    expect(a.draw.some((x:string)=>x.includes('512-398'))).toBe(true);
    expect(b.draw).toEqual([]);
    expect(c.draw.sort()).toEqual(a.draw.sort());
    for(const x of frames){
      expect(x.counts).toEqual(a.counts);
      expect(Math.max(...x.counts)).toBe(1);
      expect(x.pose).toEqual(a.pose);
      expect(x.camera).toEqual(a.camera);
    }
    expect(errors).toEqual([]);
  } finally {
    const perf=await page.evaluate(()=>(window as any).__uw4Perf?.summary()).catch(()=>null);
    await writeFile(resolve(dir,'forest.json'),JSON.stringify({frames,errors,perf,final:await probe().catch(()=>null)},null,2));
  }
});
