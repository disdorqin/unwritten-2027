/** Immutable V/S envelope for two original transit domains; only a candidate.
 * Rebuild without --build checks every byte. Never rewrites an existing pin. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {buildCompiledRegistry} from '../export-legacy/compile-legacy-world.mjs';
import {r30DepthLinks,r30LinkPoint} from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sourcePath='assets-source/world-v4/underground/c6-pre/ramp-provider-handoff.json';
const sourceBytes=readFileSync(sourcePath,'utf8').replace(/\r\n/g,'\n'),source=JSON.parse(sourceBytes);
assert.equal(source.referenceAB,'1f451eec550a0904c66c263244d8f0677b934ca1');
assert.equal(source.mountAllowed,false);
for(const p of source.sourceHashes){
 const b=execFileSync('git',['show',source.referenceAB+':'+p.path]);
 assert.equal(sha(b),p.sha256);
 assert.equal(b.toString().replace(/\r\n/g,'\n'),readFileSync(p.path,'utf8').replace(/\r\n/g,'\n'));
}
const code=(await build({entryPoints:['tools/asset-pipeline/import-source/legacy-r30-corridor-export.browser.ts'],bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
const server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/capture.js"></script>')}else if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');res.end(code)}else{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/');
 const outputs=await page.evaluate(()=>window.captureOriginalCorridors());
 const root='public/models/world-v4/legacy/original-r30-corridors-r1',uri=root.slice(6)+'/',buildMode=process.argv.includes('--build');
 if(buildMode){assert(!existsSync(root));mkdirSync(root,{recursive:true})}
 const save=(file,bytes)=>{const p=root+'/'+file,b=Buffer.isBuffer(bytes)?bytes:Buffer.from(JSON.stringify(bytes)+'\n');if(buildMode){assert(!existsSync(p));writeFileSync(p,b)}else assert.deepEqual(readFileSync(p),b);return {uri:uri+file,sha256:sha(b),bytes:b.length}};
 const chunks=[],resources=[],links=[];
 for(const v of outputs){
  const old=source.links.find(l=>l.id===v.id);assert(old);assert.deepEqual(v.parameters,old.parameters);
  assert.equal(v.meshes.length,old.originalWorldMesh.length);
  let maxSourceError=0;
  for(let i=0;i<v.meshes.length;i++){
   const a=v.meshes[i],b=old.originalWorldMesh[i];assert.equal(a.name,b.name);assert.equal(a.instances,b.instances);assert.equal(a.trianglesWorldENH.length,b.trianglesWorldENH.length);
   for(let j=0;j<a.trianglesWorldENH.length;j++)for(let k=0;k<3;k++)for(let l=0;l<3;l++)maxSourceError=Math.max(maxSourceError,Math.abs(a.trianglesWorldENH[j][k][l]-b.trianglesWorldENH[j][k][l]));
  }
  assert(maxSourceError<1e-7,'original source geometry mismatch '+maxSourceError);
  const bytes=Buffer.from(v.base64,'base64'),gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  assert.equal(bytes.toString('ascii',0,4),'glTF');assert.ok(gltf.images?.length>0&&gltf.images.every(i=>i.bufferView!==undefined&&!i.uri));
  assert(!(gltf.buffers??[]).some(b=>b.uri));
  const colorNodes=gltf.nodes.filter(n=>n.extensions?.EXT_mesh_gpu_instancing);
  assert.equal(colorNodes.length,v.colors.length);
  for(const c of v.colors){
   const n=colorNodes.find(n=>n.name===c.name),attrs=n.extensions.EXT_mesh_gpu_instancing.attributes;
   assert(!Object.hasOwn(attrs,'_COLOR_0'));assert.equal(gltf.accessors[attrs.TRANSLATION].count,c.count);
   const material=gltf.materials[gltf.meshes[n.mesh].primitives[0].material];
   const factor=material.pbrMetallicRoughness?.baseColorFactor??[1,1,1,1];
   assert(c.color.every((x,i)=>Math.abs(factor[i]-x)<1e-7),'source material color lost '+c.name);
  }
  const visual={...save(v.id+'.glb',bytes),kind:'V'};
  const assetId='uw.c.legacy.r30.'+v.id,chunkId='uw.c.legacy.r30.link.'+v.id;
  function meshSpec(id,meshes){
   const vertices=[],triangles=[];for(const m of meshes)for(const t of m.trianglesWorldENH){const n=vertices.length;vertices.push(...t);triangles.push([n,n+1,n+2])}return {id,vertices,triangles}
  }
  // The original rendered Float32 end rim can be a few micrometres short
  // of the registered exact receiving foot. Use the original analytic floor
  // stations (not a padded mesh/AABB). V retains every original triangle;
  // S represents the same three authored planes with double-precision ends.
  const link=r30DepthLinks.find(x=>x.id===v.id);assert.deepEqual(link,old.parameters);
  const floorV=meshSpec('original-floor-v',old.originalWorldMesh.filter(m=>m.name==='depth-link-floor'));
  const vertices=[0,link.landingRun,link.length-link.landingRun,link.length].flatMap(t=>[-link.width/2,link.width/2].map(l=>{const p=r30LinkPoint(link,t,l);return [p.east,p.north,p.height]}));
  const floor={id:'original-exact-contract-floor',vertices,triangles:[0,2,4].flatMap(i=>[[i,i+2,i+3],[i,i+3,i+1]])};
  const tangent=[(link.end.east-link.start.east)/link.length,(link.end.north-link.start.north)/link.length];
  for(const p of floorV.vertices){
   const t=(p[0]-link.start.east)*tangent[0]+(p[1]-link.start.north)*tangent[1],side=-(p[0]-link.start.east)*tangent[1]+(p[1]-link.start.north)*tangent[0];
   const ideal=r30LinkPoint(link,Math.max(0,Math.min(link.length,t)),Math.max(-link.width/2,Math.min(link.width/2,side)));
   assert(Math.hypot(p[0]-ideal.east,p[1]-ideal.north,p[2]-ideal.height)<.001,'V deviates from original floor contract');
  }
  const wall=meshSpec('original-envelope',old.originalWorldMesh.filter(m=>!['depth-link-floor','depth-link-inlaid-wayfinding'].includes(m.name)));
  const sidecar={schemaVersion:2,assetId,source:'original R30 source geometry '+source.referenceAB,frame:{space:'world',axes:'ENH'},floors:[],colliders:[],surfaces:[floor],obstacles:[wall]};
  const support={...save(v.id+'.collider.json',sidecar),kind:'S'};
  const asset={schemaVersion:1,assetId,owner:'C',revision:'original-r30-corridor-r1',kind:'fixed-static',source:{path:'tools/voxel-tavern/town-blockout/town-c-r30-depth-corridor.ts',licenseId:'local-original',sourceRevision:source.referenceAB},visual:{lods:[{level:0,uri:visual.uri}],materialFamily:'wood-stone',bounds:v.bounds},collision:{uri:support.uri,supportRequired:true},anchors:[],dependencies:[]};
  const chunk={schemaVersion:1,chunkId,domainId:old.domainId,bounds:v.bounds,assets:[asset],instances:[{instanceId:assetId+'.i00',assetId,domainId:old.domainId,chunkId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]};
  chunks.push(chunk);resources.push(visual,support);
  links.push({id:v.id,domainId:old.domainId,chunkId,parameters:old.parameters,existingDomain:old.existingDomain,sourceAuthority:'r30LinkPassage and existing server portal policy only',maxSourceError,floorTriangles:floorV.triangles.length,exactSupportTriangles:floor.triangles.length,obstacleTriangles:wall.triangles.length,renderMeshes:v.meshes.length,colorBatches:v.colors,originalInstances:v.meshes.reduce((n,m)=>n+m.instances,0),embeddedImages:gltf.images.length,visual,support,entryAllowed:false});
 }
 const opts={assetRoot:resolve('public/models'),publicRoot:resolve('public/models'),sidecarRoot:resolve('public/models'),includeCollisionIntegrity:true};
 const compiled=buildCompiledRegistry(chunks,opts),reg=save('registry.json',compiled);
 const envelope={schemaVersion:1,selectionId:'c-original-r30-corridors-r1',candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,registryUri:reg.uri,registrySha256:reg.sha256,registryBytes:reg.bytes,chunkIds:compiled.chunks.map(c=>c.chunkId),domains:compiled.chunks.map(c=>c.domainId),counts:{chunks:2,instances:2,assets:2,resources:4},resources:resources.sort((a,b)=>a.uri.localeCompare(b.uri)),sourceRef:source.referenceAB,sourceHandoffSha256:sha(sourceBytes),links,note:'Original corridors only; old receiving rooms and legal server transfers remain separate. No owner cutover or entry permission.'};
 const meta=save('envelope.json',envelope);
 console.log(JSON.stringify({meta,links:links.map(l=>({...l,parameters:undefined,existingDomain:undefined})),registry:reg}));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
