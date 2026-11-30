import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=path.resolve(process.argv[2]??'.evidence/goal-b-cloud-practice');
await mkdir(out,{recursive:true});
const require=createRequire(path.join(root,'package.json')),vr=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(vr.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',fixture:true,scope:'optional scenic rings in explicit cloudsea training fixture; not canonical terrain or transfer',checks:[],errors:[]};
let server,browser,page;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:960,height:640}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text())});
 await page.addInitScript(()=>document.addEventListener('goal-b-cloudsea-frame',e=>window.lastCloudFrame=e.detail));
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/cloudsea-starport-review.html';
 await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.lastCloudFrame?.drawCalls>0,null,{timeout:30000});
 const snap=()=>page.evaluate(()=>window.lastCloudFrame);
 async function shot(name){await page.screenshot({path:path.join(out,name+'.jpg'),quality:85});result.checks.push({name,...await snap()});}
 await shot('01-assembly');
 await page.keyboard.press('e');for(const part of ['1','2','3'])await page.keyboard.press(part);
 await page.waitForFunction(()=>window.lastCloudFrame.assembled);
 await shot('02-assembled');
 async function move(key,axis,target){
  await page.keyboard.down('Shift');await page.keyboard.down(key);
  try{await page.waitForFunction(({axis,target})=>window.lastCloudFrame.foot[axis]<=target+.23,{axis,target},{timeout:16000});}
  finally{await page.keyboard.up(key);await page.keyboard.up('Shift');}
 }
 await move('w','east',330);await move('a','north',662);
 const at=await snap();assert.ok(Math.hypot(at.foot.east-330,at.foot.north-662)<.7);
 await shot('03-runway');await page.keyboard.press('e');
 await page.waitForFunction(()=>window.lastCloudFrame.launchArmed);
 assert.equal((await snap()).airborne,false);await shot('03b-armed');
 await page.keyboard.down('Shift');
 try{
  await page.waitForFunction(()=>window.lastCloudFrame.practice.count>=1,null,{timeout:35000});await shot('04-ring-one');
  await page.waitForFunction(()=>window.lastCloudFrame.practice.complete,null,{timeout:35000});await shot('05-three-rings');
 }finally{await page.keyboard.up('Shift');}
 const end=await snap();assert.equal(end.fixture,true);assert.equal(end.practice.count,3);assert.equal(end.practice.complete,true);assert.equal(end.rejected,0);
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(e){result.failure=String(e);process.exitCode=1;if(page){result.last=await page.evaluate(()=>window.lastCloudFrame).catch(()=>undefined);await page.screenshot({path:path.join(out,'failed.jpg'),quality:85}).catch(()=>{});}}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,failure:result.failure,errors:result.errors,checks:result.checks.map(c=>({name:c.name,foot:c.foot,practice:c.practice,flight:c.flight?.phase,walked:c.walked,rejected:c.rejected}))}));}
