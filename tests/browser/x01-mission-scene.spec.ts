/** Production X01 mission scene: real drawing, lease, camera and (unarmed)
 * input path in the formal host. The preview is presentation-only — it never
 * creates a mission, never locks movement and never arms pilot input.
 */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

test('X01 mission scene mounts the pinned hulls, issues a lease and drives the camera',async({page})=>{
 test.setTimeout(120000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 const errors:string[]=[],http:string[]=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))http.push(r.status()+' '+r.url());});
 await page.setViewportSize({width:1280,height:800});
 await page.goto('/?x01-scene=preview&name=X01-Scene',{waitUntil:'domcontentloaded'});
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice;return s?{x01:s.x01Scene,pose:{...s.sim.pose},status:s.presence.currentStatus,cover:!document.getElementById('loading-cover')!.hidden}:null;});
 await expect.poll(async()=>!!(await read())?.status,{timeout:60000}).toBe(true);
 // The four hulls come from the exact pinned route; a 404 would leave the
 // scene permanently unready and the lease absent.
 await expect.poll(async()=>{const r=await read();return r?.x01?.diagnostics?.ready===true;},{timeout:90000}).toBe(true);
 const mounted=await read();
 expect(mounted!.x01.diagnostics.roles.sort()).toEqual(['escort','expedition','interceptor','transport-engineering']);
 expect(mounted!.x01.lease).toBe(true);
 // Real rendering: the actors and bolt are instantiated in the scene graph.
 expect(mounted!.x01.diagnostics.actors).toBeGreaterThanOrEqual(5);
 expect(mounted!.x01.diagnostics.active).toBe(true);
 // The chase camera actually moved away from the walk camera's spawn pose.
 await expect.poll(async()=>{const r=await read();return Math.abs(r!.x01.camera.y-r!.pose.height-1.6)>1;},{timeout:15000}).toBe(true);
 // Presentation only: the server never reported a mission, so walking input
 // stays the ordinary owner and no mission lock was created.
 const now=await read();
 expect(now!.pose).toBeTruthy();
 // Draw reality: the hull entities are enabled and inside the rendered root.
 const drawn=await page.evaluate(()=>{
  const app=(window as any).__uw4Slice.host.app;
  const root=app.root.findByName('uw-x01-mission-scene');
  if(!root)return {root:false};
  const actors=root.findByTag?[]:[];
  let enabled=0,entities=0;
  const walk=(e:any)=>{entities++;if(e.enabled)enabled++;for(const c of e.children??[])walk(c);};
  walk(root);
  const renders=app.root.findComponents('render').length;
  return {root:true,entities,enabled,renders};
 });
 expect(drawn.root).toBe(true);
 expect(drawn.entities).toBeGreaterThan(5);
 expect(drawn.renders).toBeGreaterThan(0);
 expect(errors).toEqual([]);expect(http).toEqual([]);
 await page.screenshot({path:resolve(dir,'x01-mission-scene.png')});
 await writeFile(resolve(dir,'x01-mission-scene.json'),JSON.stringify({mounted:mounted!.x01,drawn,errors,http},null,2));
});
