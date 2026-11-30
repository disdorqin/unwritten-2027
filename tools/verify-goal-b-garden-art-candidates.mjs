import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]??'.evidence/goal-b-garden-art-candidates');
await mkdir(output,{recursive:true});
const require=createRequire(path.join(root,'package.json'));
const voxelRequire=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(voxelRequire.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',errors:[],shots:[],scope:'independent visual fit on real city model, not a production or traversal certification'};
let server,browser,page;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text())});
 page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+r.url())});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-garden-art-candidates.html';
 const cases=process.argv.includes('--service-only')?['clinic','seed','gallery','dorm'].flatMap(r=>['entry','near'].flatMap(p=>['before','sample'].map(m=>[m,p,r]))):[['catalogue',''],['before','entry'],['sample','entry'],['before','near'],['sample','near'],['before','entry','residence'],['sample','entry','residence'],['before','near','residence'],['sample','near','residence']];
 for(const [mode,pose,room='greenhouse'] of cases.filter(c=>(!process.argv.includes('--residence-only')||c[2]==='residence')&&(!process.argv.includes('--no-catalogue')||c[0]!=='catalogue'))){
  result.step=room+'-'+mode+'-'+pose;
  await page.setViewportSize(mode==='catalogue'?{width:900,height:1500}:{width:1280,height:800});
  await page.goto(url+'?mode='+mode+'&pose='+pose+'&room='+room,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:30000});
  const report=await page.evaluate(()=>JSON.parse(document.body.dataset.evidence||'null'));
  if(report&&mode==='sample'){assert.equal(report.masked,0);const expected={clinic:3,seed:4,gallery:2,dorm:3,residence:9,greenhouse:36};assert.equal(report.placements,expected[room]);assert.equal(report.leafCount,room==='greenhouse'?108:0);}
  await page.screenshot({path:path.join(output,(room!=='greenhouse'?room+'-':'')+mode+(pose?'-'+pose:'')+'.jpg'),quality:90});
  result.shots.push({mode,pose,room,report});
  if(mode==='sample'&&pose==='entry'){
   const start=JSON.parse(await page.locator('body').getAttribute('data-motion'));
   try{await page.keyboard.down('w');await page.waitForFunction(()=>JSON.parse(document.body.dataset.motion).walked>=1.8,null,{timeout:6000});}finally{await page.keyboard.up('w');}
   const inside=JSON.parse(await page.locator('body').getAttribute('data-motion'));
   try{await page.keyboard.down('s');await page.waitForFunction(p=>Math.hypot(JSON.parse(document.body.dataset.motion).foot.x-p.x,JSON.parse(document.body.dataset.motion).foot.z-p.z)<=.12,start.foot,{timeout:6000});}finally{await page.keyboard.up('s');}
   const returned=JSON.parse(await page.locator('body').getAttribute('data-motion'));
   assert.equal(returned.rejected,0);result.shots.at(-1).motion={start,inside,returned};
  }
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=String(error);process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));}
