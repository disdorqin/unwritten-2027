/** Deterministic source-local V/S selections, separate from historical pins. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
const sha=b=>createHash('sha256').update(b).digest('hex'),read=p=>JSON.parse(readFileSync(p));
const base='assets-source/world-v4/underground/c6-pre/',runtime='public/models/world-v4/underground/runtime/';
const fixed={river:'fc13187fdad490dea1ca86260e6d9eed7b44e6287ad7a23035ae2c3898731eca',city:'ec81d971823e351c85f37d0b9a059a5defb257e5b158c991c99f083e166dd253',palace:'02465502af6b03ef7df1f36bae04729e49641341dd7cd37b3093f7d149ce8332'};
const groups=process.argv.filter(v=>Object.hasOwn(fixed,v));assert(groups.length);
const code=(await build({entryPoints:['tools/asset-pipeline/import-source/legacy-deep-aperture-owner.browser.ts'],bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
const server=createServer((req,res)=>{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<script type="module" src="/capture.js"></script>')}else if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');res.end(code)}else{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const id of groups){
  const prefix=id==='palace'?'c08-palace-seam':'c08-seam',source=read(base+prefix+'-source.json'),s=source.groups.find(g=>g.id===id),rev=read(base+prefix+'-revision.json').groups.find(g=>g.group===id);
  for(const p of source.sources){const b=execFileSync('git',['show',source.referenceOld+':'+p.path]);assert.equal(sha(b),p.sha256);assert.equal(b.toString().replace(/\r\n/g,'\n'),readFileSync(p.path,'utf8').replace(/\r\n/g,'\n'))}
  const envBytes=readFileSync(runtime+'c-aperture-'+id+'-review.envelope.json');assert.equal(sha(envBytes),fixed[id]);const env=JSON.parse(envBytes);assert.deepEqual(env.sourceSelectors,s.records);assert.equal(env.entryAllowed,false);
  const job={id,region:s.region,frame:rev.oldFrame,selectors:s.records,solidIds:s.selected.filter(x=>x.solid).map(x=>x.id)};
  const page=await browser.newPage();page.on('pageerror',e=>console.error(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const {outputs,probeHits,...result}=await page.evaluate(job=>window.captureDeepAperture(job),job);await page.close();
  if(process.argv.includes('--probe')){console.log(JSON.stringify({group:id,probeHits}));continue}
  const root='public/models/world-v4/legacy/original-'+id+'-aperture-'+(id==='palace'?'r1':'r2'),buildMode=process.argv.includes('--build');
  if(buildMode){assert(!existsSync(root+'/support.json'));mkdirSync(root,{recursive:true})}
  const save=(p,b)=>{if(buildMode){assert(!existsSync(p));writeFileSync(p,b)}else assert.deepEqual(readFileSync(p),b)};
  const visual={};
  for(const {mode,base64,nodes} of outputs){const bytes=Buffer.from(base64,'base64'),j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));assert.equal(bytes.toString('ascii',0,4),'glTF');assert.ok(j.meshes.length>0);assert.ok(j.images?.every(i=>i.bufferView!==undefined&&!i.uri)??true);const p=root+'/'+mode+'.glb';save(p,bytes);visual[mode]={uri:p.slice(6),sha256:sha(bytes),bytes:bytes.length,nodes,embeddedImages:j.images?.length??0}}
  const data={schemaVersion:1,candidateOnly:true,mountAllowed:false,entryAllowed:false,authority:'none',group:id,domainId:env.domainId,ownerChunk:env.ownerChunk,apertureEnvelopeSha256:fixed[id],oldFrame:job.frame,region:job.region,oldSafeFoot:env.links[1].oldSafeFoot,boundary:env.links[1].point,source:source.sources,selectors:s.records,solidIds:job.solidIds,oldV:visual.closed,newV:visual.open,...result,note:'Scoped actual original source capture. Selected instance owners removed in open variant; new candidate jamb owns remnants. No authority, original world owner not replaced.'};
  const bytes=Buffer.from(JSON.stringify(data)+'\n');save(root+'/support.json',bytes);
  console.log(JSON.stringify({group:id,supportSha256:sha(bytes),supportBytes:bytes.length,visual,matched:result.matched.length,floor:result.floor.triangles.length,closedWall:result.closedWall.triangles.length,openWall:result.openWall.triangles.length,retainedTriangles:result.retainedTriangles,removedTriangles:result.removedTriangles}));
 }
}finally{await browser?.close();await new Promise(r=>server.close(r))}
