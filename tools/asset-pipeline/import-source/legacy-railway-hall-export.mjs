/** Capture the actual station builder, not an invented repair-platform proxy. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {buildRailwayStation} from '../../voxel-tavern/town-blockout/landmark-station.ts';
import {extensionPlots} from '../../voxel-tavern/town-blockout/town-extension.ts';
import {readWalkGeometry} from '../../voxel-tavern/town-blockout/landmark-kit.ts';
import {buildCompiledRegistry} from '../export-legacy/compile-legacy-world.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const root='public/models/world-v4/legacy/original-railway-hall-r1',uri=root.slice(6)+'/';
const source='tools/voxel-tavern/town-blockout/landmark-station.ts';
const code=(await build({entryPoints:['tools/asset-pipeline/import-source/legacy-railway-hall-export.browser.ts'],bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
const server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/capture.js"></script>')}else if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');res.end(code)}else{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();page.on('pageerror',e=>console.error(e));await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>typeof window.captureRailwayHall==='function');
 const v=await page.evaluate(()=>window.captureRailwayHall());
 const plot=extensionPlots.find(p=>p.id==='railway-station'),model=buildRailwayStation();
 model.position.set(plot.origin[0],plot.origin[2],-plot.origin[1]);
 const walk=readWalkGeometry(model),world=b=>({min:[b.min[0],-b.max[2],b.min[1]],max:[b.max[0],-b.min[2],b.max[1]]});
 assert.deepEqual(v.floors,walk.floors.map(world));assert.deepEqual(v.colliders,walk.colliders.map(world));assert.deepEqual(v.placement,[526,329,26]);
 const b=Buffer.from(v.base64,'base64'),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);assert(!(g.buffers??[]).some(b=>b.uri));assert((g.images??[]).every(i=>i.bufferView!==undefined&&!i.uri));
 const instanceNodes=g.nodes.filter(n=>n.extensions?.EXT_mesh_gpu_instancing);
 assert(instanceNodes.length>0);
 assert(instanceNodes.every(n=>!Object.hasOwn(n.extensions.EXT_mesh_gpu_instancing.attributes,'_COLOR_0')));
 assert.equal(instanceNodes.reduce((sum,n)=>sum+g.accessors[n.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count,0),v.sourceInstances);
 const buildMode=process.argv.includes('--build');if(buildMode){assert(!existsSync(root));mkdirSync(root,{recursive:true})}
 const save=(file,bytes)=>{const p=root+'/'+file,buf=Buffer.isBuffer(bytes)?bytes:Buffer.from(JSON.stringify(bytes)+'\n');if(buildMode){assert(!existsSync(p));writeFileSync(p,buf)}else assert.deepEqual(readFileSync(p),buf);return {uri:uri+file,sha256:sha(buf),bytes:buf.length}};
 const assetId='uw.final.legacy.railway-hall.original',chunkId='uw.final.legacy.railway-hall',visual={...save('hall.glb',b),kind:'V'};
 const support={...save('hall.collision.json',{schemaVersion:2,assetId,source:'original buildRailwayStation/readWalkGeometry',frame:{space:'world',axes:'ENH'},floors:v.floors,colliders:v.colliders}),kind:'S'};
 const sourceHash=sha(readFileSync(source,'utf8').replace(/\r\n/g,'\n'));
 const asset={schemaVersion:1,assetId,owner:'total-control',revision:'original-railway-hall-r1',kind:'fixed-static',source:{path:source,licenseId:'local-original',sourceRevision:sourceHash},visual:{lods:[{level:0,uri:visual.uri}],materialFamily:'original-railway-hall',bounds:v.bounds},collision:{uri:support.uri,supportRequired:true},anchors:[],dependencies:[]};
 const chunk={schemaVersion:1,chunkId,domainId:'town',bounds:v.bounds,assets:[asset],instances:[{instanceId:assetId+'.i00',assetId,domainId:'town',chunkId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]};
 const registry=buildCompiledRegistry([chunk],{assetRoot:resolve('public/models'),publicRoot:resolve('public/models'),sidecarRoot:resolve('public/models'),includeCollisionIntegrity:true}),reg=save('registry.json',registry);
 const envelope={schemaVersion:1,selectionId:'original-railway-hall-r1',candidateOnly:true,authority:'none',scope:'indexed-review-only',entryAllowed:false,openApertures:false,registryUri:reg.uri,registrySha256:reg.sha256,registryBytes:reg.bytes,chunkIds:[chunkId],domains:['town'],counts:{chunks:1,instances:1,assets:1,resources:2},resources:[support,visual],sourceHashes:{[source]:sourceHash},placement:v.placement,floors:v.floors.length,blockers:v.colliders.length,sourceInstances:v.sourceInstances,batches:v.batches,embeddedImages:g.images?.length??0};
 console.log(JSON.stringify({meta:save('envelope.json',envelope),visual,support,floors:v.floors.length,blockers:v.colliders.length,sourceInstances:v.sourceInstances,batches:v.batches,embeddedImages:envelope.embeddedImages,bounds:v.bounds}));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
