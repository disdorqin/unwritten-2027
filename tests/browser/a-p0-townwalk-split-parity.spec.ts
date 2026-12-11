import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

test('authored town-walk root shards render the same browser frame as the original GLB',async({page})=>{
 test.setTimeout(120000);
 const scratch=process.env.A_P0_SPLIT_DIR!,out=resolve(process.env.JA02_EVIDENCE_DIR!);
 await mkdir(out,{recursive:true});
 const report=JSON.parse(await readFile(resolve(scratch,'../evidence/town-street-glb-subtree-probe.json'),'utf8'));
 const parts=await Promise.all(report.parts.map(async(part:any)=>{
  const bytes=await readFile(resolve(scratch,part.output));
  return {...part,sha256:createHash('sha256').update(bytes).digest('hex'),bytes};
 }));
 const byPath=new Map(parts.map((part:any)=>['/p0-splits/'+part.output,part]));
 await page.route('**/p0-splits/**',async route=>{
  const part=byPath.get(new URL(route.request().url()).pathname);
  if(!part){await route.abort();return;}
  await route.fulfill({status:200,contentType:'model/gltf-binary',body:part.bytes});
 });
 await page.addInitScript(()=>{Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{configurable:true,value:()=>Promise.reject(new Error('pointer lock disabled in isolated QA'))});});
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await expect.poll(()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice,p=s?.sim?.pose,d=s?.presence?.currentDomain;
  return !!(s&&s.presence.currentStatus==='connected'&&document.getElementById('loading-cover')?.hidden===true
   &&s.loader.report().chunks.some((c:any)=>c.chunkId==='town-street'&&c.state==='mounted')
    &&s.support.query({domainId:d,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24}));
 }),{timeout:90000}).toBe(true);
 const sourceShot=resolve(out,'p0-townwalk-original.png'),splitShot=resolve(out,'p0-townwalk-split.png');
 await page.waitForTimeout(500);
 await page.locator('#app-canvas').screenshot({path:sourceShot});
 const mounted=await page.evaluate(async(rows:any[])=>{
  const s=(window as any).__uw4Slice,app=s.host.app;
  const ProbeContainers=new (s.containers.constructor as any)(app,0,0,undefined,1);
  const instanceId='uw.town.town-street.original-town-walk.01.i01';
  const original=app.root.findByName(instanceId+':visual');
  if(!original?.parent)throw Error('original mounted town-walk render root missing');
  const parent=original.parent,entries:any[]=[],entities:any[]=[];
  for(const row of rows){
   const entry=await ProbeContainers.load({assetId:'p0-probe-'+row.rootId,revision:row.sha256,level:0,
    uri:'/p0-splits/'+row.output,byteLength:row.sourceBytes,contentHash:row.sha256});
   const entity=entry.instantiate('p0-probe-'+row.rootId+':visual');parent.addChild(entity);entries.push(entry);entities.push(entity);
  }
  const count=(root:any)=>{let meshes=0,nodes=0;const visit=(e:any)=>{nodes++;meshes+=e.render?.meshInstances?.length??0;for(const c of e.children??[])visit(c)};visit(root);return {nodes,meshes}};
  const before=count(original),after=entities.map(count).reduce((a,x)=>({nodes:a.nodes+x.nodes,meshes:a.meshes+x.meshes}),{nodes:0,meshes:0});
  original.enabled=false;
  return {before,after,entities:entities.length};
 },parts.map(({rootId,output,sourceBytes,sha256})=>({rootId,output,sourceBytes,sha256})));
 await expect.poll(()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice,p=s.sim.pose;
   return !!s.support.query({domainId:s.presence.currentDomain,east:p.east,north:p.north,heightH:p.height+.12,maxDrop:.24});
 }),{timeout:15000}).toBe(true);
 await page.waitForTimeout(300);
 await page.locator('#app-canvas').screenshot({path:splitShot});
 const comparison=JSON.parse(execFileSync('python',['-c',String.raw`from PIL import Image,ImageChops,ImageStat
import json,sys
a=Image.open(sys.argv[1]).convert('RGB');b=Image.open(sys.argv[2]).convert('RGB')
assert a.size==b.size,(a.size,b.size)
d=ImageChops.difference(a,b);gray=d.convert('L');hist=gray.histogram()
total=a.width*a.height;changed=sum(hist[9:]);mean=sum(ImageStat.Stat(d).mean)/3
print(json.dumps({'size':a.size,'meanChannelError':mean,'pixelsDeltaOver8':changed,'changedRatio':changed/total}))
assert mean<1.0 and changed/total<0.005`,sourceShot,splitShot],{encoding:'utf8'}));
 expect(mounted.entities).toBe(parts.length);
 expect(mounted.after.meshes).toBe(mounted.before.meshes);
 expect(comparison.meanChannelError).toBeLessThan(1.0);
 await writeFile(resolve(out,'p0-townwalk-visual-parity.json'),JSON.stringify({renderer:await page.evaluate(()=>((window as any).__uw4Slice.host.backend)),roots:parts.map((x:any)=>({id:x.rootId,name:x.name,gzipBytes:x.gzipBytes})),mounted,comparison,sceneRootPreserved:true},null,2));
});
