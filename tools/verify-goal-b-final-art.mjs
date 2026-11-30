import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),out=path.resolve(process.argv[2]??'.evidence/goal-b-final-art');
await mkdir(out,{recursive:true});
const req=createRequire(path.join(root,'package.json')),vr=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(vr.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=req('playwright');
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',scope:'same real scene, supported local inspection start, native short entry and return, not public transfer',errors:[],shots:[],walks:[]};
let server,browser,page;
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:960,height:640}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text())});
 await page.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=undefined;document.addEventListener('goal-b-weiyang-frame',e=>window.lastWeiyangFrame=e.detail);});
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-weiyang-review.html';
 const snap=()=>page.evaluate(()=>window.lastWeiyangFrame);
 async function open(room,pose,art){
  await page.goto(base+'?art='+art+'&art-inspect='+room+'&pose='+pose,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(({room,pose,art})=>window.lastWeiyangFrame?.artInspect===room&&window.lastWeiyangFrame.pose===pose&&window.lastWeiyangFrame.art===art&&window.lastWeiyangFrame.draws>0,{room,pose,art},{timeout:35000});
 }
 async function shot(name){await page.locator('header,.pad,.lookpad,.decks,.panel').evaluateAll(es=>es.forEach(e=>e.style.visibility='hidden'));await page.screenshot({path:path.join(out,name+'.jpg'),quality:85});const s=await snap();result.shots.push({name,foot:s.foot,yaw:s.yaw,draws:s.draws,triangles:s.triangles});await page.locator('header,.pad,.lookpad,.decks,.panel').evaluateAll(es=>es.forEach(e=>e.style.visibility=''));}
 const rooms=['broadcast','captain','docking','life-observation','life-engine','life-cold-storage','life-antenna-watch','life-dining','life-berth','life-medical','life-escape'];
 for(const room of rooms){
  const pose='entry';result.step=room;
  for(const art of ['before','sample']){await open(room,pose,art);await shot(room+'-'+art);}
  const a=result.shots.at(-2),b=result.shots.at(-1);assert.deepEqual(a.foot,b.foot);assert.equal(a.yaw,b.yaw);
  // Local review starts at actual clear portal. Advance ~1m and back using normal input.
  const start=await snap();await page.keyboard.down('w');
  try{await page.waitForFunction(()=>window.lastWeiyangFrame.walked>=.9,null,{timeout:6000});}finally{await page.keyboard.up('w');}
  const inside=await snap();await page.keyboard.down('s');
  try{await page.waitForFunction(p=>Math.hypot(window.lastWeiyangFrame.foot.east-p.east,window.lastWeiyangFrame.foot.north-p.north)<.12,start.foot,{timeout:6000});}finally{await page.keyboard.up('s');}
  const end=await snap();assert.equal(end.blocked,0);result.walks.push({room,from:start.foot,inside:inside.foot,to:end.foot,walked:end.walked,blocked:end.blocked});
  if(['broadcast','captain','life-engine','life-cold-storage'].includes(room)){for(const art of ['before','sample']){await open(room,'main',art);await shot(room+'-main-'+art);}}
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(e){result.failure=String(e);process.exitCode=1;if(page)await page.screenshot({path:path.join(out,'failed.jpg'),quality:80}).catch(()=>{});}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,step:result.step,shots:result.shots.length,walks:result.walks.length,errors:result.errors,failure:result.failure}));}
