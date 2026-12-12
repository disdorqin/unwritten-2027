import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// C0 surface-parity probe: the three audited town-walk roots are 51/164/242.
// This pinpoints the residence/shop roots 201/204/207 that the P0 audit never
// counted, then checks whether each authored placement is actually mounted and
// contributes a culled draw in the ordinary formal WebGL2 host.
test('long-hall/cabins/lantern-workshop are mounted and drawn in the real town frame',async({page})=>{
 test.setTimeout(120000);
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});
 await page.setViewportSize({width:1280,height:720});
 await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}));
 const issues:string[]=[];
 page.on('pageerror',e=>issues.push('pageerror '+e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))issues.push(r.status()+' '+new URL(r.url()).pathname);});
 await page.goto('/?backend=webgl2&prewarm=off',{waitUntil:'domcontentloaded'});

 const roots=[
  {name:'long-hall',rootId:201,chunk:'town-street-long-hall-201',view:[237,20,-314]},
  {name:'cabins',rootId:204,chunk:'town-street-cabins-204',view:[237,20,-200]},
  {name:'lantern-workshop',rootId:207,chunk:'town-street-lantern-workshop-207',view:[115,20,-115]},
 ];
 // C3 remainder: existence-only (mounted + entity + mesh), no camera-dependent
 // draw claim because these subtrees share one placement transform and their
 // per-subtree world bounds are not pinned by this probe.
 const remainder=[
  {name:'memorial',rootId:184,chunk:'town-street-memorial-184'},
  {name:'market-stalls',rootId:216,chunk:'town-street-market-stalls-216'},
  {name:'glasshouse',rootId:226,chunk:'town-street-glasshouse-226'},
  {name:'stage',rootId:255,chunk:'town-street-stage-255'},
  {name:'unnamed-258',rootId:258,chunk:'town-street-unnamed-258-258'},
  {name:'mascot-sheep-pen',rootId:266,chunk:'town-street-mascot-sheep-pen-266'},
 ];
 type RootRef={name:string;rootId:number;chunk:string;view?:number[]};
 const inspect=(roots:readonly RootRef[]) => page.evaluate((roots:readonly RootRef[])=>{
  const s=(window as any).__uw4Slice;if(!s?.loader)return null;
  const app=s.host.app,rows=s.loader.report().chunks;
  const byName=(id:string)=>app.root.findByName(id);
  return {phase:s.townEnvironment?.phase,domain:s.presence.currentDomain,pose:{...s.sim.pose},
   roots:roots.map(r=>{
    const instance='uw.town.town-street.original-town-walk.01.i01.node-'+r.rootId;
    const chunk=rows.find((c:any)=>c.chunkId===r.chunk);
    const entity=byName(instance);
    const meshes=entity?.findComponents('render').flatMap((c:any)=>c.meshInstances??[])??[];
    return {name:r.name,chunkState:chunk?.state,entity:!!entity,meshCount:meshes.length,
     enabled:entity?.enabled};
   }),
   chunks:rows.filter((c:any)=>roots.some(r=>r.chunk===c.chunkId)).map((c:any)=>({id:c.chunkId,state:c.state,reason:c.error})),
   log:s.log};
 },roots as any);

 const allPresence=[...roots,...remainder];
 await expect.poll(async()=>{
  const v=await inspect(allPresence as any);if(!v)return false;
  return v.roots.every((r:any)=>r.chunkState==='mounted'&&r.entity&&r.meshCount>0);
 },{timeout:90000}).toBe(true);
 const mounted=await inspect(allPresence);

 // Per-root culled draw count under a camera placed at the authored transform
 // look-at, proving the mounted mesh is actually in the rendered frame and not
 // merely present in the hierarchy.
 const draws:any[]=[];
 for(const r of roots){
  const row=await page.evaluate(async (r)=>{
   const g=window as any,s=g.__uw4Slice,app=s.host.app,cam=app.root.findComponents('camera').find((c:any)=>c.enabled);
   if(g.__c0Review)app.off('prerender',g.__c0Review);
   g.__c0Review=()=>{cam.fov=58;cam.entity.setPosition(r.view[0],r.view[1],r.view[2]);cam.entity.lookAt(r.view[0],r.view[1]-4,r.view[2]+8);};
   app.on('prerender',g.__c0Review);
   await new Promise<void>(done=>app.once('frameend',()=>done()));
   const culled=app.scene.layers.getLayerByName('World')?.getCulledInstances(cam.camera);
   const instance='uw.town.town-street.original-town-walk.01.i01.node-'+r.rootId;
   const count=[...(culled?.opaque??[]),...(culled?.transparent??[])].filter((draw:any)=>{
    for(let p=draw.node;p;p=p.parent)if(p.name===instance)return true;return false;
   }).length;
   return {name:r.name,culledDraws:count};
  },r);
  draws.push(row);
  await page.locator('#app-canvas').screenshot({path:resolve(dir,'c0-residence-'+r.name+'.png')});
  expect(row.culledDraws).toBeGreaterThan(0);
 }
 expect(issues).toEqual([]);
 await writeFile(resolve(dir,'c0-residence-parity.json'),JSON.stringify({mounted,draws,issues,scope:'ordinary formal WebGL2 host; 201/204/207 culled by camera; 184/216/226/255/258/266 existence-only (mounted+entity+mesh, no camera claim); three town-walk residence/shop roots not counted by P0 audit'},null,2));
});
