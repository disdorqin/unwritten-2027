import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=path.resolve(process.argv[2]??'.evidence/goal-b-garden-touch');
await mkdir(out,{recursive:true});
const require=createRequire(path.join(root,'package.json')),vr=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(vr.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',scope:'Chromium touch emulation, not physical phone; native pointer controls and canonical terrain',checks:[],errors:[]};
let server,browser,page,cdp;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 page=await context.newPage();cdp=await context.newCDPSession(page);
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text())});
 await page.addInitScript(()=>document.addEventListener('goal-b-garden-frame',e=>window.lastGardenFrame=e.detail));
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-floating-garden-review.html?terrain=ga21';
 const snap=()=>page.evaluate(()=>window.lastGardenFrame);
 async function shot(name){await page.screenshot({path:path.join(out,name+'.jpg'),quality:85});result.checks.push({name,...await snap()});}
 async function hold(code,fn,arg,timeout=10000){
  const b=await page.locator('[data-hold="'+code+'"]').boundingBox();assert.ok(b);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:1}]});
  try{await page.waitForFunction(fn,arg,{timeout});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 }
 async function tap(code){await page.locator('[data-action="'+code+'"]').tap();}
 await page.goto(base+'&inspect=greenhouse',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.lastGardenFrame?.draws>0,null,{timeout:45000});
 const start=await snap(),station=start.observationStations[0];
 await hold('KeyD',s=>window.lastGardenFrame.foot.north<=s.north+.55,station);
 await tap('KeyE');await page.waitForFunction(()=>window.lastGardenFrame.observation.count===1);await shot('01-touch-observe');
 await tap('KeyR');await page.waitForFunction(()=>window.lastGardenFrame.observation.count===0);await shot('02-touch-reset');
 await tap('KeyE');await page.waitForFunction(()=>window.lastGardenFrame.observation.count===1);await shot('03-touch-repeat');
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lastGardenFrame?.observation?.count===0);
 await shot('04-reload-clears-local-state');
 await page.goto(base+'&room=isles&inspect=glide',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.lastGardenFrame?.launchInspect&&window.lastGardenFrame.draws>0,null,{timeout:45000});
 const p=(await snap()).launch;
 await hold('KeyW',p=>Math.hypot(window.lastGardenFrame.foot.east-p.east,window.lastGardenFrame.foot.north-p.north)<=.23,p);
 await tap('KeyE');await page.waitForFunction(()=>window.lastGardenFrame.flight?.phase==='glide');await shot('05-touch-glide');
 await page.waitForFunction(()=>Math.hypot(window.lastGardenFrame.foot.east-380,window.lastGardenFrame.foot.north-360)<=11,null,{timeout:20000});
 await hold('KeyS',()=>window.lastGardenFrame.flight?.phase==='landed',null,20000);
 const landed=await snap();assert.equal(landed.practice.complete,true);assert.equal(landed.practice.count,3);assert.equal(landed.flight.recovered,false);assert.equal(landed.rejected,0);await shot('06-touch-landed');
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(e){result.failure=String(e);process.exitCode=1;if(page)result.last=await page.evaluate(()=>window.lastGardenFrame).catch(()=>undefined);}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,failure:result.failure,errors:result.errors,checks:result.checks.map(c=>({name:c.name,foot:c.foot,observation:c.observation,practice:c.practice,rejected:c.rejected}))}));}
