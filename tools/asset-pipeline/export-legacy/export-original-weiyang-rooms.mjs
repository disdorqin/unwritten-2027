/** Export the exact existing original ship's non-ring static components
 * with their original textures/materials. Independent loopback browser;
 * no user Chrome profile, no gameplay, no auth, no model substitute.
 * Default dry run writes only the per-run scratch. --write promotes the
 * successfully closed source set to the D-owned public asset directory. */
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const root=process.cwd(),evidence=resolve(root,'.evidence');
mkdirSync(evidence,{recursive:true});
const scratch=mkdtempSync(join(evidence,'d-original-weiyang-export-'));
const oldEnv=Object.fromEntries(['TEMP','TMP','TMPDIR'].map(k=>[k,process.env[k]]));
for(const k of Object.keys(oldEnv))process.env[k]=scratch;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
let vite,browser;
try{
 vite=await createServer({root,configFile:false,cacheDir:join(scratch,'vite-cache'),
  server:{host:'127.0.0.1',port:0,strictPort:true},optimizeDeps:{noDiscovery:true,include:['three','three/addons/loaders/GLTFLoader.js','three/addons/exporters/GLTFExporter.js']},
  plugins:[{name:'d-weiyang-export-only',configureServer(server){server.middlewares.use('/__weiyang_export',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset=utf-8><title>Original Weiyang source export</title>')})}}]});
 await vite.listen();
 const address=vite.httpServer?.address();if(!address||typeof address==='string')throw Error('Vite address');
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+address.port+'/__weiyang_export');
 const capture=await page.evaluate(async()=>{
  const base='/tools/voxel-tavern/town-blockout/';
  const {createGoalBWeiyangScene}=await import(base+'goal-b-weiyang-scene.ts');
  const {loadWeiyangArtKit}=await import(base+'goal-b-weiyang-art-kit.ts');
  const {loadGoalBWeiyangWindowSky}=await import(base+'goal-b-weiyang-window-sky.ts');
  // Resolve bare packages via a Vite-served module, not CDN.
  const {Group,Box3,GLTFExporter,batchOriginalRoom}=await import('/tools/asset-pipeline/export-legacy/d-weiyang-export-browser.ts');
  const artKit=await loadWeiyangArtKit(),sky=await loadGoalBWeiyangWindowSky();
  const ship=await createGoalBWeiyangScene({artKit,windowSkyTexture:sky});
  try{
   const policies=[...ship.cabins.sourceSupport(),ship.lifeBand.sourceSupport(),...ship.deckZones.sourceSupport(),ship.expeditionPort.sourceSupport()];
   const objects=new Map(ship.ports.map(c=>[c.id,c.room]));
   objects.set('life-band',ship.lifeBand.group);
   objects.set('expedition-port',ship.expeditionPort.group);
   for(const p of ship.deckZones.anchors){
    const object=ship.deckZones.group.getObjectByName('weiyang-zone-'+p.id);
    if(!object)throw Error('Missing authored zone '+p.id);objects.set(p.id,object);
   }
   ship.group.updateMatrixWorld(true);
   const assets=[];
   for(const p of policies){
    const original=objects.get(p.id);if(!original)throw Error('Missing original '+p.id);
    const bounds=new Box3().setFromObject(original);if(bounds.isEmpty())throw Error('Empty '+p.id);
    const clone=original.clone(true),root=new Group();root.name='original-weiyang-'+p.id;
    // The frozen source already carries its world ENH placement. Bake that
    // matrix once, then use an identity registry instance transform.
    original.matrixWorld.decompose(clone.position,clone.quaternion,clone.scale);
    clone.matrixAutoUpdate=true;root.add(clone);root.updateMatrixWorld(true);
    let meshes=0,instances=0,textures=0;
    const textureSet=new Set();
    clone.traverse(o=>{
     o.userData={}; // renderer-only export; no state/authority extras
     if(o.isMesh||o.isLine){meshes++;if(o.isInstancedMesh)instances+=o.count;
      for(const m of Array.isArray(o.material)?o.material:[o.material])for(const v of Object.values(m??{}))if(v?.isTexture)textureSet.add(v);}
    });
    textures=textureSet.size;
    const batch=batchOriginalRoom(root);
    let glb;try{glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true,trs:true});}finally{batch.dispose();}
    if(!(glb instanceof ArrayBuffer)||!meshes)throw Error('Invalid GLB '+p.id);
    const bytes=new Uint8Array(glb);let binary='';
    for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    assets.push({id:p.id,height:p.height,bounds:{min:[bounds.min.x,-bounds.max.z,bounds.min.y],max:[bounds.max.x,-bounds.min.z,bounds.max.y]},meshes,instances,textures,
     drawBefore:batch.before.draws,drawAfter:batch.after.draws,triangles:batch.before.triangles,batches:batch.batches,glb:btoa(binary)});
   }
   return {policies,assets};
  }finally{ship.dispose();artKit.dispose();sky.dispose();}
 });
 if(errors.length)throw Error(errors.join('\n'));
 if(capture.policies.length!==10||capture.assets.length!==10)throw Error('Original room source set is incomplete');
 const artifacts=capture.assets.map(({glb,...row})=>{
  const bytes=Buffer.from(glb,'base64');
  if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB '+row.id);
  const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  if(!json.meshes?.length||!json.nodes?.length||json.buffers.some(b=>b.uri)||json.images?.some(i=>i.uri))throw Error('Non-closed GLB '+row.id);
  return {...row,uri:'/models/world-v4/weiyang/original-rooms-v1/'+row.id+'.glb',bytes:bytes.length,sha256:sha(bytes),images:json.images?.length??0,extensions:json.extensionsUsed??[],data:bytes};
 });
 const manifest={schemaVersion:1,domainId:'weiyang-hub',source:'original-goal-b-weiyang-scene',policy:'static-room-only; closed expedition leaves; no elevator or travel permission',
  rooms:capture.policies,assets:artifacts.map(({data,...p})=>p)};
 const bytes=Buffer.from(JSON.stringify(manifest)+'\n'),pin={uri:'/models/world-v4/weiyang/original-rooms-v1/manifest.json',bytes:bytes.length,sha256:sha(bytes)};
 const dest=process.argv.includes('--write')?resolve(root,'public/models/world-v4/weiyang/original-rooms-v1'):join(scratch,'assets');
 mkdirSync(dest,{recursive:true});
 for(const row of artifacts)writeFileSync(join(dest,row.id+'.glb'),row.data);
 writeFileSync(join(dest,'manifest.json'),bytes);
 if(process.argv.includes('--write'))writeFileSync(resolve(root,'src/shared/original-weiyang-rooms-pin.json'),JSON.stringify(pin)+'\n');
 console.log('D_ORIGINAL_WEIYANG_EXPORT '+JSON.stringify({pin,assets:manifest.assets,totalBytes:artifacts.reduce((n,a)=>n+a.bytes,0),wrote:process.argv.includes('--write')}));
}finally{
 try{await browser?.close()}finally{await vite?.close()}
 for(const [k,v] of Object.entries(oldEnv))if(v===undefined)delete process.env[k];else process.env[k]=v;
 rmSync(scratch,{recursive:true,force:true});
}
