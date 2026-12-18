import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import sirv from 'sirv';

// Original 3.6 production-renderer reference. Local fixed camera only;
// never test a gameplay gate, mutate an original file, or contact a server.
const fixed='dbd2c6e018a0fa989d333f3818a748050cdfc37b';
const checkout=resolve(process.argv[2]),scratch=process.env.DEVSPACE_MANAGED_TEMP;
if(!scratch||execFileSync('git',['-C',checkout,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==fixed)
 throw Error('Use the exact original checkout and a managed scratch directory');
if(execFileSync('git',['-C',checkout,'status','--porcelain'],{encoding:'utf8'}).trim())
 throw Error('The reference checkout must be unmodified');
const old=resolve(checkout,'tools/voxel-tavern'),out=resolve(scratch,'old-reference'),report=resolve(scratch,'evidence');
process.env.TOWN_COUNTED_POINT_RELEASE='1';
process.env.VITE_TOWN_RELEASE=fixed;
const {build}=await import(pathToFileURL(resolve(old,'node_modules/vite/dist/node/index.js')).href);
const townShots=process.argv.includes('--clocktower-sides');
const sides=[{id:'clocktower-west',eye:[198,14.5,-216],target:[226,21,-223]},
 {id:'clocktower-east',eye:[254,14.5,-216],target:[226,21,-223]}];
const frame="  const startEast = x, startNorth = n;";
const view="      } else renderer.render(scene, camera);";
const inject=[
"const s12Audit=townQaPreviewOrigin()&&profileTown&&previewOptions.has('s12Audit');",
"if(s12Audit){x=522.33;n=355.44;ground=26;yaw=Number(previewOptions.get('yaw'));pitch=Number(previewOptions.get('pitch'));}",
 "const referenceSides="+JSON.stringify(sides)+";",
 "const clockSideAudit=townQaPreviewOrigin()&&profileTown?referenceSides.find(v=>v.id===previewOptions.get('clocktowerSide')):undefined;",
].join('\n');
const camera=[
"if(s12Audit){faceFrom(x,n,27.65,Number(previewOptions.get('yaw')),Number(previewOptions.get('pitch')));",
"camera.fov=58;camera.updateProjectionMatrix();}",
 "if(clockSideAudit){camera.position.fromArray(clockSideAudit.eye);camera.lookAt(new Vector3().fromArray(clockSideAudit.target));camera.fov=58;camera.updateProjectionMatrix();}",
"renderer.render(scene,camera);",
"if(s12Audit||clockSideAudit)(window as any).__s12Reference={eye:camera.position.toArray(),fov:camera.fov,draws:renderer.info.render.calls,clock:fixedVisualClock,station:productionRidge.stationReady,facilities:!!productionRidge.facilities,clocktower:!!architecture.get('clocktower')?.visible,sky:scene.background instanceof Color?scene.background.getHex():null};"
].join('\n');
await build({root:old,configFile:resolve(old,'vite.config.ts'),mode:'town-preview',build:{outDir:out},plugins:[{
 name:'original-s12-fixed-camera-readonly',enforce:'pre',
 transform(code,id){
  if(!id.replaceAll(sep,'/').endsWith('/town-blockout/viewer.ts'))return;
  if(code.split(frame).length!==2||code.split(view).length!==2)throw Error('Exact original camera hooks not found');
  return code.replace(frame,inject+'\n'+frame).replace(view,'      } else {\n'+camera+'\n      }');
 }
}]});
await mkdir(report,{recursive:true});
const pageFiles=sirv(out,{dev:true,extensions:[]}),sourceFiles=sirv(resolve(checkout,'public'),{dev:true,extensions:[]});
const server=createServer((q,r)=>{
 if(q.url==='/healthz'){r.writeHead(200,{'content-type':'text/plain','cache-control':'no-store'}).end('town-preview '+fixed);return;}
 if(q.url?.startsWith('/presence')){r.writeHead(503,{'cache-control':'no-store'}).end();return;}
 if(q.url?.startsWith('/?'))q.url='/town-blockout.html'+q.url.slice(1);
 pageFiles(q,r,()=>sourceFiles(q,r,()=>r.writeHead(404).end()));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
let browser;
const receipt={ref:fixed,scope:'3.6 renderer fixed-camera screenshot only; no gameplay, stock or networking signed',photos:[],errors:[]};
try{
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 // Prevent any outbound login or telemetry; only exact local built assets.
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 page.on('pageerror',e=>receipt.errors.push(String(e)));
 const shots=townShots?sides:[{id:'s12-toward-line'}];
 for(const shot of shots){
  const query=townShots?'&clocktowerSide='+shot.id:'&s12Audit&yaw=.202&pitch=-.44';
  const response=await page.goto('http://127.0.0.1:'+server.address().port+'/?profile&pAuditLightClock=day'+query,{waitUntil:'domcontentloaded'});
  if(!response?.ok())throw Error('The original static entry did not load');
  await page.waitForFunction(town=>!document.body.classList.contains('town-entry-pending')&&
   (town?window.__s12Reference?.clocktower:window.__s12Reference?.facilities)&&window.__s12Reference?.draws>20,townShots,{timeout:70000});
  const state=await page.evaluate(()=>window.__s12Reference);
  const id='original-v36-'+shot.id;
  await page.screenshot({path:resolve(report,id+'.png')});
  receipt.photos.push({id,state});
 }
 if(receipt.errors.length)throw Error('Original client error: '+receipt.errors[0]);
}finally{
 await writeFile(resolve(report,'original-v36-s12-reference.json'),JSON.stringify(receipt,null,2));
 await browser?.close();server.close();
}
