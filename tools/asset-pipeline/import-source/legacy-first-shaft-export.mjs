/** Deterministic first-fall V build from original source only. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const sha=b=>createHash('sha256').update(b).digest('hex');
const old=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'));
const source={...old.source,'tools/voxel-tavern/town-blockout/town-c-r30-first-shaft.ts':'3e4f883ff5bec7298df7346ad4247c540c2fd53f','tools/voxel-tavern/town-blockout/town-c-r30-lift-presentation.ts':'3508e3b4c08550cfb354526e5851cb94d454e276','src/presence/underground-first-shaft-runtime.ts':'45d0f90ceb53f9043450d9b275cba2c4df2bd25e','tools/voxel-tavern/town-blockout/town-za31-crater-winch.ts':'575fcf2943026dd8d518a6699b70797c3b6fc337'};
for(const [p,h] of Object.entries(source))assert.equal(execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim(),h);
const code=(await build({entryPoints:['tools/asset-pipeline/import-source/legacy-first-shaft-export.browser.ts'],bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
const server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/capture.js"></script>')}else if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');res.end(code)}else{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();page.on('pageerror',e=>console.error(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/');
 const {outputs,samples,geometry}=await page.evaluate(()=>window.captureFirstShaft());
 const root='public/models/world-v4/legacy/original-first-shaft-r1',buildMode=process.argv.includes('--build');
 if(buildMode){assert(!existsSync(root+'/manifest.json'));mkdirSync(root,{recursive:true})}
 const save=(p,bytes)=>{if(buildMode){assert(!existsSync(p));writeFileSync(p,bytes)}else assert.deepEqual(readFileSync(p),bytes)};
 const assets=[];
 for(const {id,base64,...meta} of outputs){
  const bytes=Buffer.from(base64,'base64'),j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  assert.equal(bytes.toString('ascii',0,4),'glTF');assert.ok(j.meshes.length>0);assert.ok(j.images?.every(i=>i.bufferView!==undefined&&!i.uri)??true);
  const p=root+'/'+id+'.glb';save(p,bytes);assets.push({id,uri:p.slice(6),sha256:sha(bytes),bytes:bytes.length,kind:'V',...meta,nodes:j.nodes.length,embeddedImages:j.images?.length??0});
 }
 const p=root+'/source-clock.json',clock=Buffer.from(JSON.stringify(samples)+'\n');save(p,clock);
 const manifest={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',source,geometry,assets,sourceClock:{uri:p.slice(6),sha256:sha(clock),bytes:clock.length,count:samples.length},note:'Original first shaft cover, winch, slanted bore and cage, original mine pool water/rail/wreck. Must consume mutually exclusive original owners. Bed is original rock, water is not arbitrary walkable S. No entry or travel grant.'};
 const raw=Buffer.from(JSON.stringify(manifest,null,2)+'\n');save(root+'/manifest.json',raw);
 console.log(JSON.stringify({manifestSha256:sha(raw),assets,geometry:{...geometry,approaches:geometry.approaches.length},sourceClock:manifest.sourceClock}));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
