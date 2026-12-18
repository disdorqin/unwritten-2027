/** Manager-only isolated visual export; no mounting or edits to R1 scene. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch,'manager workspace required');
const prefix='tools/asset-pipeline/import-source/';
const audit=JSON.parse(execFileSync(process.execPath,['--import','tsx',prefix+'legacy-mine-gallery-gap-audit.mts'],{encoding:'utf8'}));
const first=audit.samples.find(v=>v.z===13.2);
assert(first?.bAllowed>0&&first.originalBlocksAtBAllowed===0&&audit.ranges.every(r=>r.minZ>14));
const bundle=(await build({entryPoints:[prefix+'legacy-mine-gallery-first-frame-export.browser.ts'],
 bundle:true,write:false,platform:'browser',format:'esm'})).outputFiles[0].text;
const server=createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<script type="module" src="/capture.js"></script>');}
 if(req.url==='/capture.js'){res.setHeader('Content-Type','text/javascript');return res.end(bundle);}
 res.writeHead(404).end();
});
let browser;
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();page.on('pageerror',e=>console.error(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>typeof window.captureFirstFrame==='function');
 const {base64,...meta}=await page.evaluate(()=>window.captureFirstFrame());
 assert.equal(meta.authority,'none');assert.equal(meta.defaultMount,false);
 const b=Buffer.from(base64,'base64'),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
 const groups=j.nodes.filter(n=>n.extensions?.EXT_mesh_gpu_instancing);
 assert.equal(groups.length,3);assert(j.images?.length===3&&j.images.every(i=>i.bufferView!==undefined&&!i.uri));
 for(const n of groups){
  const a=n.extensions.EXT_mesh_gpu_instancing.attributes;
  assert.equal(j.accessors[a._COLOR_0].count,j.accessors[a.TRANSLATION].count);
  assert(j.accessors[a.TRANSLATION].min[2]>12.9&&j.accessors[a.TRANSLATION].max[2]<13.5);
 }
 const dir=join(scratch,'evidence'),receipt={...meta,bytes:b.length,sha256:createHash('sha256').update(b).digest('hex'),audit};
 mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'gallery-first-frame-v.glb'),b,{flag:'wx'});
 writeFileSync(join(dir,'gallery-first-frame-v.json'),JSON.stringify(receipt,null,2),{flag:'wx'});console.log(JSON.stringify(receipt));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
