/** Deterministic binary asset build from the fixed original source geometry.
 * --build emits only new revision assets. Default verifies against frozen output. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const sha=b=>createHash('sha256').update(b).digest('hex');
const source=JSON.parse(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'));
for(const [p,h] of Object.entries(source.source))assert.equal(execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim(),h);
const code=(await build({entryPoints:['tools/asset-pipeline/import-source/legacy-return-shaft-export.browser.ts'],bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
const server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/capture.js"></script>')}else if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');res.end(code)}else{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();page.on('pageerror',e=>console.error(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/');
 const {outputs,sourceSamples,...geometry}=await page.evaluate(()=>window.captureReturnShaft());
 const root='public/models/world-v4/legacy/original-return-r1',manifestPath=root+'/manifest.json';
 const buildMode=process.argv.includes('--build');
 if(buildMode){assert(!existsSync(manifestPath),'revision already frozen');mkdirSync(root,{recursive:true})}
 const assets=[];
 for(const {id,base64,...meta} of outputs){
  const bytes=Buffer.from(base64,'base64'),j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  assert.equal(bytes.toString('ascii',0,4),'glTF');assert.ok(j.meshes.length>0);assert.ok(j.images?.every(i=>i.bufferView!==undefined&&!i.uri)??true);
  const path=root+'/'+id+'.glb';if(buildMode){assert(!existsSync(path));writeFileSync(path,bytes)}else assert.deepEqual(readFileSync(path),bytes);
  assets.push({id,uri:path.slice(6),sha256:sha(bytes),bytes:bytes.length,kind:'V',...meta,embeddedImages:j.images?.length??0,nodes:j.nodes.length});
 }
 const samples=Buffer.from(JSON.stringify(sourceSamples)+'\n'),samplePath=root+'/source-clock.json';
 const manifest={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',source:source.source,q1:source.q1,policySha256:sha(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json')),geometry,assets,sourceClock:{uri:samplePath.slice(6),sha256:sha(samples),bytes:samples.length,count:sourceSamples.length},replacementOwners:['surface-cut','mine-cut'],additiveOwners:['receiving-room','shaft-headframe'],note:'Exact detached original joined trial, not production registration. Cut surface and cut mine are mutually exclusive with their original visual owners. Original mine-cut material is the authored trial rock material, not the entire legacy mine art.'};
 const raw=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
 if(buildMode){writeFileSync(samplePath,samples);writeFileSync(manifestPath,raw)}else{assert.deepEqual(readFileSync(samplePath),samples);assert.deepEqual(readFileSync(manifestPath),raw)}
 console.log(JSON.stringify({manifestSha256:sha(raw),assets,geometry,sourceClock:manifest.sourceClock}));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
