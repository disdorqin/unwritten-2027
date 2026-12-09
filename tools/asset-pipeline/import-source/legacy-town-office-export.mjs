/** Original town office, including source-authored cellar and ring.
 * Candidate only; no server activity ownership or live registration. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {Group,Matrix4,Quaternion,Vector3} from 'three';
import {buildTownOfficeLandmark} from '../../voxel-tavern/town-blockout/landmark-town-office.ts';
import {layout} from '../../voxel-tavern/town-blockout/terrain.ts';
import {readWalkGeometry} from '../../voxel-tavern/town-blockout/landmark-kit.ts';
import {buildCompiledRegistry} from '../export-legacy/compile-legacy-world.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sourceHashes={
 'tools/voxel-tavern/town-blockout/landmark-town-office.ts':'9d20b9d2158f34635a171e5d55400764e07045d77d83ba08eb2813d29e435eab',
 'tools/voxel-tavern/town-blockout/town-voxel-person.ts':'4864f4a318fc09fd86f8150996c43f0bad20ff9af2fdc84df1143123efc6574e',
 'src/shared/town-office-cellar.ts':'5560ee94219a5ea70adff90e7d11bf721fee9b05ae95760240561835b4952205',
 'tools/voxel-tavern/town-blockout/layout.json':'c97e2e4b570b874a26833b70b1672ebab2c78dd993a1ee00a08ac16e99a26960',
 'tools/voxel-tavern/town-blockout/terrain.ts':'70b0965089c6d3c0c0dc387592559f5eb7d7debc71fd915346720deaabe2909a'
};
for(const [p,h] of Object.entries(sourceHashes))assert.equal(sha(readFileSync(p,'utf8').replace(/\r\n/g,'\n')),h,p);
const code=(await build({entryPoints:['tools/asset-pipeline/import-source/legacy-town-office-export.browser.ts'],bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
const server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/capture.js"></script>')}else if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');res.end(code)}else{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port+'/');
 const v=await page.evaluate(()=>window.captureOffice());
 const plot=layout.plots.find(p=>p.id==='town-office'),model=buildTownOfficeLandmark(plot);model.position.set(190,12,-227);new Group().add(model);
 const walk=readWalkGeometry(model),world=b=>({min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]});
 assert.deepEqual(v.floors,walk.floors.map(world));assert.deepEqual(v.colliders,walk.colliders.map(world));
 assert.equal(v.floors.length,21);assert.equal(v.colliders.length,106);assert.equal(v.cellar.steps.length,12);assert.equal(v.socketPoints.length,12);
 const b=Buffer.from(v.base64,'base64'),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);assert.equal(g.images?.length,2);assert(g.images.every(i=>i.bufferView!==undefined&&!i.uri));assert(!(g.buffers??[]).some(b=>b.uri));
 const nodes=g.nodes.filter(n=>n.extensions?.EXT_mesh_gpu_instancing);assert.equal(nodes.length,v.batches.length);
 const binStart=20+b.readUInt32LE(12)+8;
 function floatRows(id,n,components){const a=g.accessors[id],view=g.bufferViews[a.bufferView];assert.equal(a.componentType,5126);assert.equal(a.count,n);const offset=binStart+(view.byteOffset??0)+(a.byteOffset??0),stride=view.byteStride??components*4;return Array.from({length:n},(_,i)=>Array.from({length:components},(_,j)=>b.readFloatLE(offset+i*stride+j*4)))}
 let maxMatrixError=0;
 for(const batch of v.batches){const n=nodes.find(n=>n.name===batch.name),a=n.extensions.EXT_mesh_gpu_instancing.attributes;assert(!Object.hasOwn(a,'_COLOR_0'));assert.equal(g.accessors[a.TRANSLATION].count,batch.count);
 const t=floatRows(a.TRANSLATION,batch.count,3),q=floatRows(a.ROTATION,batch.count,4),s=floatRows(a.SCALE,batch.count,3);
 for(let i=0;i<batch.count;i++){const m=new Matrix4().compose(new Vector3(...t[i]),new Quaternion(...q[i]),new Vector3(...s[i]));for(let j=0;j<16;j++)maxMatrixError=Math.max(maxMatrixError,Math.abs(m.elements[j]-batch.matrices[i][j]));}}
 assert(maxMatrixError<1e-6,'office source matrix mismatch '+maxMatrixError);
 const root='public/models/world-v4/legacy/original-town-office-r1',uri=root.slice(6)+'/',buildMode=process.argv.includes('--build');
 if(buildMode){assert(!existsSync(root));mkdirSync(root,{recursive:true})}
 const save=(file,bytes)=>{const p=root+'/'+file,buf=Buffer.isBuffer(bytes)?bytes:Buffer.from(JSON.stringify(bytes)+'\n');if(buildMode){assert(!existsSync(p));writeFileSync(p,buf)}else assert.deepEqual(readFileSync(p),buf);return {uri:uri+file,sha256:sha(buf),bytes:buf.length}};
 const assetId='uw.c.legacy.town-office.original',chunkId='uw.c.legacy.town-office',visual={...save('office.glb',b),kind:'V'};
 const support={...save('office.collision.json',{schemaVersion:2,assetId,source:'original buildTownOfficeLandmark/readWalkGeometry',frame:{space:'world',axes:'ENH'},floors:v.floors.map(b=>({...b,yawRadians:0})),colliders:v.colliders.map(b=>({...b,yawRadians:0}))}),kind:'S'};
 const asset={schemaVersion:1,assetId,owner:'C',revision:'original-town-office-r1',kind:'fixed-static',source:{path:Object.keys(sourceHashes)[0],licenseId:'local-original',sourceRevision:sourceHashes[Object.keys(sourceHashes)[0]]},visual:{lods:[{level:0,uri:visual.uri}],materialFamily:'original-town-office',bounds:v.bounds},collision:{uri:support.uri,supportRequired:true},anchors:[],dependencies:[]};
 const chunk={schemaVersion:1,chunkId,domainId:'town',bounds:v.bounds,assets:[asset],instances:[{instanceId:assetId+'.i00',assetId,domainId:'town',chunkId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]};
 const registry=buildCompiledRegistry([chunk],{assetRoot:resolve('public/models'),publicRoot:resolve('public/models'),sidecarRoot:resolve('public/models'),includeCollisionIntegrity:true}),reg=save('registry.json',registry);
 const envelope={schemaVersion:1,selectionId:'c-original-town-office-r1',candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,registryUri:reg.uri,registrySha256:reg.sha256,registryBytes:reg.bytes,chunkIds:[chunkId],domains:['town'],counts:{chunks:1,instances:1,assets:1,resources:2},resources:[support,visual],sourceHashes,placement:plot.origin,floors:v.floors.length,blockers:v.colliders.length,batches:v.batches.map(({name,count})=>({name,count})),meshes:v.meshes,originalInstances:v.batches.reduce((s,b)=>s+b.count,0)+v.meshes.length,embeddedImages:g.images.length,lights:v.lights,socketPoints:v.socketPoints,cellar:v.cellar,ownerRule:'Original town-office only. Never duplicate original town office or replace post office. Existing terrain carve and server activity authority required.'};
 const meta=save('envelope.json',envelope);console.log(JSON.stringify({meta,registry:reg,visual,support,floors:v.floors.length,blockers:v.colliders.length,originalInstances:envelope.originalInstances,batches:envelope.batches,lights:v.lights.length,maxMatrixError}));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
