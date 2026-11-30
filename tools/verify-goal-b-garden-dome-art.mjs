import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=path.resolve(process.argv[2]??'.evidence/goal-b-dome-art');
await mkdir(out,{recursive:true});
const require=createRequire(path.join(root,'package.json')),vr=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(vr.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',scope:'localized canonical dome art; no production transfer',shots:[],errors:[]};
let server,browser,page;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:1280,height:800}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text())});
 await page.addInitScript(()=>document.addEventListener('goal-b-garden-frame',e=>window.lastGardenFrame=e.detail));
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-floating-garden-review.html?terrain=ga21';
 for(const pose of ['greenhouse','roots']){
  let prior;
  for(const mode of ['before','sample']){
   result.step=pose+'-'+mode;
   await page.goto(base+'&inspect='+pose+(mode==='before'?'&plants=before':''),{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(n=>window.lastGardenFrame?.draws>0&&window.lastGardenFrame.plantModules===n,mode==='before'?0:12,{timeout:45000});
   const state=await page.evaluate(()=>window.lastGardenFrame);
   assert.equal(state.fixture,false);assert.equal(state.groveCount,68);
   if(prior){assert.deepEqual(state.foot,prior.foot);assert.equal(state.yaw,prior.yaw);}
   prior=state;
   await page.locator('header').evaluate(el=>el.style.visibility='hidden');
   await page.screenshot({path:path.join(out,pose+'-'+mode+'.jpg'),quality:90});
   result.shots.push({pose,mode,...state});
   if(mode==='sample'){
    // Sidestep along the existing aisle/ring instead of walking into a planter.
    try{await page.keyboard.down('a');await page.waitForFunction(()=>window.lastGardenFrame.walked>=1.2,null,{timeout:8000});}finally{await page.keyboard.up('a');}
    try{await page.keyboard.down('d');await page.waitForFunction(n=>window.lastGardenFrame.foot.north<=n+.15,state.foot.north,{timeout:8000});}finally{await page.keyboard.up('d');}
    const end=await page.evaluate(()=>window.lastGardenFrame);assert.equal(end.rejected,0);result.shots.at(-1).motion={walked:end.walked,foot:end.foot,rejected:end.rejected};
   }
  }
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(e){result.failure=String(e);process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));}
