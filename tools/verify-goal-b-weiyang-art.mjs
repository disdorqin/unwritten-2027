import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]??'.evidence/goal-b-art01');
await mkdir(output,{recursive:true});
const require=createRequire(path.join(root,'package.json'));
const voxelRequire=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(voxelRequire.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),trackedDirty:execFileSync('git',['status','--porcelain','--untracked-files=no'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',errors:[],shots:[],walks:[]};
let server,browser,page;
const snap=()=>page.evaluate(()=>window.lastWeiyangFrame);
const overlay='header,.pad,.lookpad,.decks,.panel';
async function capture(name){
 await page.locator(overlay).evaluateAll(elements=>elements.forEach(el=>el.style.visibility='hidden'));
 await page.screenshot({path:path.join(output,name+'.jpg'),quality:90});
 const frame=await snap();result.shots.push({name,foot:frame.foot,yaw:frame.yaw,pitch:frame.pitch,art:frame.art,draws:frame.draws,triangles:frame.triangles});
 await page.locator(overlay).evaluateAll(elements=>elements.forEach(el=>el.style.visibility=''));
}
async function open(room,pose,art){
 await page.goto(base+'/goal-b-weiyang-review.html?art='+art+'&art-inspect='+room+'&pose='+pose);
 await page.waitForFunction(({art,room,pose})=>window.lastWeiyangFrame?.art===art&&window.lastWeiyangFrame?.artInspect===room&&window.lastWeiyangFrame?.pose===pose&&window.lastWeiyangFrame?.draws>0,{art,room,pose},{timeout:35000});
 await page.evaluate(()=>new Promise(requestAnimationFrame));
}
let base;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'warn'});await server.listen();
 base='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern';
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text()+' @ '+m.location().url)});
 page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+r.url())});
 await page.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=undefined;document.addEventListener('goal-b-weiyang-frame',e=>window.lastWeiyangFrame=e.detail);});
 if(!process.argv.includes('--no-sheet')){
  await page.setViewportSize({width:960,height:660});
  await page.goto(base+'/goal-b-weiyang-art-candidates.html');await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:35000});
  await page.screenshot({path:path.join(output,'asset-candidates.jpg'),quality:90});await page.setViewportSize({width:1280,height:800});
 }
 if(!process.argv.includes('--sheet-only')){
 for(const room of ['bridge','reactor']){
  for(const pose of ['entry','main','detail',room==='bridge'?'chart':'side']){
    for(const art of ['before','sample']){
      result.step=room+' '+pose+' '+art;
      await open(room,pose,art);await capture(room+'-'+pose+'-'+art);
    }
    const a=result.shots.at(-2),b=result.shots.at(-1);
    assert.deepEqual(a.foot,b.foot);assert.equal(a.yaw,b.yaw);assert.equal(a.pitch,b.pitch);
  }
  result.step=room+' short native entry/return';
  await open(room,'entry','sample');const start=await snap(),sign=room==='bridge'?1:-1;
  try{await page.keyboard.down('w');await page.waitForFunction(({north,sign})=>(window.lastWeiyangFrame.foot.north-north)*sign>=4.0,{north:start.foot.north,sign},{timeout:10000});}finally{await page.keyboard.up('w');}
  const inside=await snap();await capture(room+'-walk-in');
  try{await page.keyboard.down('s');await page.waitForFunction(({north,sign})=>(window.lastWeiyangFrame.foot.north-north)*sign<=.12,{north:start.foot.north,sign},{timeout:10000});}finally{await page.keyboard.up('s');}
  const exit=await snap();result.walks.push({room,start:start.foot,inside:inside.foot,exit:exit.foot,walked:exit.walked,blocked:exit.blocked});assert.equal(exit.blocked,0);
 }
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=String(error);process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));}
