import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=path.resolve(process.argv[2]??'.evidence/goal-b-ground-art');
await mkdir(out,{recursive:true});
const require=createRequire(path.join(root,'package.json')),vr=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(vr.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',scope:'same-position local GA21 candidate, no transfer authority',shots:[],errors:[]};
let server,browser,page;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:1100,height:700}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text())});
 await page.addInitScript(()=>document.addEventListener('goal-b-garden-frame',e=>window.lastGardenFrame=e.detail));
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-floating-garden-review.html';
 for(const room of ['dome','isles']){
  let prior;
  for(const appearance of ['legacy','garden']){
   const name=room+'-'+appearance;
   await page.goto(base+'?terrain=ga21&room='+room+(room==='isles'?'&inspect=glide':'')+(appearance==='legacy'?'&ground=before':''),{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(a=>window.lastGardenFrame?.draws>0&&window.lastGardenFrame.appearance===a,appearance,{timeout:30000});
   const state=await page.evaluate(()=>window.lastGardenFrame);
   assert.equal(state.fixture,false);assert.equal(state.terrainSeed,20270102);
   if(prior){assert.deepEqual(state.foot,prior.foot);assert.equal(state.yaw,prior.yaw);assert.equal(state.triangles,prior.triangles);}
   prior=state;
   await page.locator('header').evaluate(el=>el.style.visibility='hidden');
   await page.screenshot({path:path.join(out,name+'.jpg'),quality:90});
   result.shots.push({name,...state});
  }
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(e){result.failure=String(e);process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));}
