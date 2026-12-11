import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('original lighthouse dynamic beacon reattaches to its independently streamed GLB root',async({page})=>{
 test.setTimeout(120000);
 const out=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(out,{recursive:true});
 const errors:string[]=[],httpErrors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.addInitScript(()=>{Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{configurable:true,value:()=>Promise.reject(new Error('pointer lock disabled in isolated QA'))});});
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});
 const inspect=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s?.presence)return null;
  const app=s.host.app,anchor=app.root.findByName('lighthouse-beacon'),expected='uw.town.town-street.original-town-walk.01.i01.node-242';
  const ancestors:string[]=[];for(let p=anchor;p;p=p.parent)ancestors.push(p.name);
  const chunk=s.loader.report().chunks.find((c:any)=>c.chunkId==='town-street-lighthouse-242');
  const meshes=anchor?.findComponents('render').flatMap((c:any)=>c.meshInstances??[])??[];
  return {connected:s.presence.currentStatus==='connected',chunk:chunk&&{state:chunk.state,entities:chunk.runtime.sceneEntities},anchor:!!anchor,
   rootBound:ancestors.includes(expected),ancestors,meshCount:meshes.length,material:meshes[0]?.material?.name,
   environment:s.townEnvironment?.phase,enabled:anchor?.enabled,errors:(window as any).__uw4Slice.log};
 });
 await expect.poll(async()=>{
  const state=await inspect();if(state?.chunk?.state==='failed')throw Error(JSON.stringify(state));
  return !!(state?.connected&&state.chunk?.state==='mounted'&&state.anchor&&state.rootBound&&state.meshCount===1
   &&state.material==='original lighthouse additive beam');
 },{timeout:90000}).toBe(true);
 const state=await inspect();
 expect(state?.ancestors).toContain('uw.town.town-street.original-town-walk.01.i01.node-242');
 expect(state?.enabled).toBe(['nightfall','deep-night'].includes(state?.environment));
 expect(errors).toEqual([]);expect(httpErrors).toEqual([]);
 await page.screenshot({path:resolve(out,'p0-lighthouse-shard.png')});
 await writeFile(resolve(out,'p0-lighthouse-shard.json'),JSON.stringify({state,errors,httpErrors},null,2));
});
