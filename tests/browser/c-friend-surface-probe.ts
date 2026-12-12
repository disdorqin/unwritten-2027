import type {Page} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// Called from the existing staged west roundtrip. Camera changes never affect
// movement or residency. Remove the hook before sending any further input.
export async function surfaceProbe(page:Page,dir:string,site:'tower'|'lake'|'rim'|'return') {
  const views={
    tower:[254,132,-180,226,105,-221], lake:[69,22,-182,50,11,-206],
    rim:[-64,13,-158,-68.5,11.4,-161.9], return:null,
  };
  const view=views[site];
  if(view)await page.evaluate(v=>{
    const g=window as any,app=g.__uw4Slice.host.app,c=app.root.findComponents('camera').find((x:any)=>x.enabled);
    g.cShot=()=>{c.entity.setPosition(v[0],v[1],v[2]);c.entity.lookAt(v[3],v[4],v[5])};
    app.on('prerender',g.cShot);
  },view);
  try {
    await page.waitForTimeout(800);
    const sample=await page.evaluate(()=>{
      const g=window as any,s=g.__uw4Slice,app=s.host.app,c=app.root.findComponents('camera').find((x:any)=>x.enabled);
      const culled=app.scene.layers.getLayerByName('World').getCulledInstances(c.camera);
      const draws=[...culled.opaque,...culled.transparent];
      const names=new Map<string,number>();
      for(const i of draws)for(let p=i.node;p;p=p.parent){
        if(/clocktower|sculpture-island|za29-.*staging|original-front-forest:|original-town-walk\.01\.i01$/.test(p.name)){
          names.set(p.name,(names.get(p.name)??0)+1);break;
        }
      }
      const slot=s.loader.getSlot('original-west/q1-crater/0:0'),domain=s.presence.currentDomain;
      const owners=s.support.bodyBlockingSurfaces({east:499.79204362666985,north:419.18079236881584,radius:.27,standH:30.549047547744145})
        .map((x:any)=>x.id);
      const forest=app.root.find((n:any)=>n.enabled&&n.name.startsWith('original-front-forest:')).length;
      const lake=[135,185,230].map(north=>s.support.query({east:50,north,heightH:10.42,maxDrop:.84,domainId:'town'})?.canonicalId??null);
      return {pose:{...s.sim.pose},domain,revision:s.presence.domainRevisionValue,backend:s.host.backend,phase:s.townEnvironment?.phase,
        status:s.presence.currentStatus,blocked:s.sim.blockedCount,owners,forest,lake,draws:Object.fromEntries(names),
        guard:!!app.root.findByName('za29-crater-staging'),rim:slot?.state,lod:slot?.mounted?.lod,
        pin:slot?.mounted?.loads.map((x:any)=>x.key.contentHash),fov:c.fov};
    });
    await writeFile(resolve(dir,site+'.json'),JSON.stringify({site,view,sample},null,2));
    if(view)await page.locator('#app-canvas').screenshot({path:resolve(dir,site+'.png')});
  } finally {
    if(view)await page.evaluate(()=>{const g=window as any;g.__uw4Slice.host.app.off('prerender',g.cShot);delete g.cShot});
  }
}
