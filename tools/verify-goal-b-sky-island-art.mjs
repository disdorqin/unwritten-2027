import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=path.resolve(process.argv[2]??'.evidence/goal-b-island-art');
await mkdir(out,{recursive:true});
const require=createRequire(path.join(root,'package.json')),vr=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(vr.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
const cloudOnly=process.argv.includes('--cloud-only');
const result={cloudOnly,source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',scope:'actual full sky city candidate; exterior art cameras and local supported tree pose; not transfer',shots:[],errors:[]};
let server,browser,page;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:1280,height:800}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text())});
 await page.addInitScript(()=>document.addEventListener('sky-city-frame',e=>window.lastSkyFrame=e.detail));
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/sky-city-review.html';
 for(const pose of ['cliff','panorama','tree']){
  let prior;
  for(const mode of ['before','sample']){
   result.step=pose+'-'+mode;
   await page.goto(base+'?artInspect='+pose+(mode==='before'?(cloudOnly?'&cloudscape=before':'&islandArt=before'):''),{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(({pose,mode,cloudOnly})=>window.lastSkyFrame?.tier==='full'&&window.lastSkyFrame.artInspect===pose&&window.lastSkyFrame.islandArt===(cloudOnly||mode==='sample')&&window.lastSkyFrame.cloudArt===(mode==='sample')&&window.lastSkyFrame.drawCalls>0,{pose,mode,cloudOnly},{timeout:45000});
   const state=await page.evaluate(()=>window.lastSkyFrame);
   if(prior){assert.deepEqual(state.camera,prior.camera);assert.deepEqual(state.foot,prior.foot);}
   prior=state;
   await page.locator('header,.hud,#controls,#status').evaluateAll(els=>els.forEach(el=>el.style.visibility='hidden'));
   await page.screenshot({path:path.join(out,pose+'-'+mode+'.jpg'),quality:90});
   result.shots.push({pose,mode,camera:state.camera,foot:state.foot,draws:state.drawCalls,triangles:state.triangles});
   if(pose==='tree'&&mode==='sample'){
    await page.keyboard.press('m');await page.waitForFunction(()=>window.lastSkyFrame.dream===true);
    await page.screenshot({path:path.join(out,'tree-dream.jpg'),quality:90});
    await page.keyboard.press('m');await page.waitForFunction(()=>window.lastSkyFrame.dream===false);
    try{await page.keyboard.down('d');await page.waitForFunction(z=>window.lastSkyFrame.foot.z>=z+1.4,state.foot.z,{timeout:6000});}finally{await page.keyboard.up('d');}
    const inside=await page.evaluate(()=>window.lastSkyFrame.foot);
    try{await page.keyboard.down('a');await page.waitForFunction(z=>window.lastSkyFrame.foot.z<=z+.16,state.foot.z,{timeout:6000});}finally{await page.keyboard.up('a');}
    result.motion={start:state.foot,inside,end:await page.evaluate(()=>window.lastSkyFrame.foot)};
   }
  }
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(e){result.failure=String(e);process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));}
