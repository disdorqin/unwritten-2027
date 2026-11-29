import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]??'.evidence/goal-b-garden-browser');
const room=process.argv.includes('--isles')?'isles':'dome';
await mkdir(output,{recursive:true});
const require=createRequire(path.join(root,'package.json'));
const voxelRequire=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(voxelRequire.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
let server,browser,page;
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),room,fixture:true,status:'failed',errors:[],checks:[]};
const snap=()=>page.evaluate(()=>window.lastGardenFrame);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
async function turn(yaw){
 for(let i=0;i<16;i++){
  const delta=wrap(yaw-(await snap()).yaw);if(Math.abs(delta)<.004)return;
  const dx=Math.round(Math.max(-200,Math.min(200,delta/.003)));
  await page.mouse.move(380,250);await page.mouse.down();await page.mouse.move(380+dx,250);await page.mouse.up();
  await page.evaluate(()=>new Promise(requestAnimationFrame));
 }
 throw Error('turn did not converge');
}
async function walk(east,north,epsilon=.18,run=true){
 const from=(await snap()).foot;const distance=Math.hypot(east-from.east,north-from.north);if(distance<=epsilon)return;
 // Native pointer quantization cannot hold sub-decimetre accuracy over hundreds
 // of metres. Retarget short segments while preserving real input/physics.
 if(distance>40){const segments=Math.ceil(distance/35);for(let i=1;i<=segments;i++)await walk(from.east+(east-from.east)*i/segments,from.north+(north-from.north)*i/segments,epsilon,run);return;}
 await turn(Math.atan2(east-from.east,north-from.north));
 try{
  if(run)await page.keyboard.down('Shift');await page.keyboard.down('w');
  await page.waitForFunction(({east,north,epsilon})=>Math.hypot(window.lastGardenFrame.foot.east-east,window.lastGardenFrame.foot.north-north)<=epsilon,{east,north,epsilon},{timeout:40000});
 }finally{await page.keyboard.up('w');await page.keyboard.up('Shift');}
}
async function shot(name){await page.screenshot({path:path.join(output,name+'.jpg'),quality:80});result.checks.push({name,...await snap()});}
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:760,height:500}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text()+' @ '+m.location().url)});
 page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+r.url())});
 await page.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=undefined;document.addEventListener('goal-b-garden-frame',e=>window.lastGardenFrame=e.detail);});
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-floating-garden-review.html?room='+room);
 await page.waitForFunction(()=>window.lastGardenFrame?.draws>0,null,{timeout:45000});await shot('01-entry');
 if(room==='dome'){
  result.step='greenhouse';
  for(const p of [[140,140],[208,140],[208,172],[208,192]])await walk(...p);
  await turn(Math.PI/2);await shot('02-greenhouse-interior');
  await turn(0);await shot('03-greenhouse-aisle');await walk(208,230);
  result.step='crystal-root-garden';
  for(const p of [[280,240],[342,340],[343.8,340]])await walk(...p);
  await turn(Math.PI/2);await shot('04-crystal-root-garden');
  for(const p of [[342,340],[280,240],[208,230],[208,140],[140,140],[80,64]])await walk(...p);
 }else{
  result.step='stair';
  const {stair,landing,launch}=await snap();
  const dx=stair.end.east-stair.start.east,dn=stair.end.north-stair.start.north,len=Math.hypot(dx,dn);
  // Approach from behind the first tread, not through either solid rail.
  await walk(200,350);
  await walk(stair.start.east-dx/len*3,stair.start.north-dn/len*3);
  await walk(stair.start.east,stair.start.north,.12,false);
  await turn(Math.atan2(stair.end.east-stair.start.east,stair.end.north-stair.start.north));await shot('02-stair-foot');
  for(const t of [.25,.5,.75,1]){
   await walk(stair.start.east+(stair.end.east-stair.start.east)*t,stair.start.north+(stair.end.north-stair.start.north)*t,.16);
   await shot('stair-'+t);
  }
  assert.ok(Math.abs((await snap()).foot.height-72)<.18);
  await walk(landing.end.east,landing.end.north,.15);await walk(250,280,.15);await turn(Math.PI/2);await shot('03-island-top');
  result.step='glide';
  await walk(launch.east,launch.north,.10,false);await turn(launch.heading);await shot('04-glide-lip');
  await page.keyboard.press('e');await page.waitForFunction(()=>window.lastGardenFrame.airborne===true,null,{timeout:5000});
  try{
   await page.keyboard.down('s');
   await page.waitForFunction(()=>window.lastGardenFrame.flight?.phase==='glide',null,{timeout:5000});await shot('05-gliding');
   await page.waitForFunction(()=>window.lastGardenFrame.flight?.phase==='landed',null,{timeout:20000});
  }finally{await page.keyboard.up('s');}
  const landed=await snap();assert.equal(landed.flight.recovered,false);
  assert.ok(Math.hypot(landed.foot.east-380,landed.foot.north-360)<5,'actual input reaches safe glide ring apron');
  await shot('06-glide-landed');
  result.step='return';
  // Route avoids the main isle's rocky underside and the approach piers.
  await walk(400,340);await walk(400,70);await walk(80,70);await walk(80,64);
 }
 await turn(Math.PI);await shot('07-return');assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=String(error);if(page){try{await shot('failed')}catch{}}process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({source:result.source,room,result:result.status,step:result.step,checks:result.checks.map(({name,foot,walked,rejected,flight})=>({name,foot,walked,rejected,flight:flight&&{phase:flight.phase,recovered:flight.recovered,horizontalMetres:flight.horizontalMetres}})),errors:result.errors,failure:result.failure}));}
