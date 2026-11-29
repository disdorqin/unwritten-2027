import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]??'.evidence/goal-b-weiyang-browser');
await mkdir(output,{recursive:true});
const require=createRequire(path.join(root,'package.json'));
const voxelRequire=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(voxelRequire.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
let server,browser,page;
const result={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),status:'failed',errors:[],checks:[]};
const snap=()=>page.evaluate(()=>window.lastWeiyangFrame);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
async function turn(yaw){
 for(let i=0;i<16;i++){
  const delta=wrap(yaw-(await snap()).yaw);if(Math.abs(delta)<.006)return;
  const dx=Math.round(Math.max(-200,Math.min(200,delta/.003)));
  await page.mouse.move(380,250);await page.mouse.down();await page.mouse.move(380+dx,250);await page.mouse.up();
  await page.evaluate(()=>new Promise(requestAnimationFrame));
 }
 throw Error('turn did not converge');
}
async function walk(east,north,epsilon=.15){
 const from=(await snap()).foot;if(Math.hypot(east-from.east,north-from.north)<=epsilon)return;
 await turn(Math.atan2(east-from.east,north-from.north));
 try{await page.keyboard.down('Shift');await page.keyboard.down('w');await page.waitForFunction(({east,north,epsilon})=>Math.hypot(window.lastWeiyangFrame.foot.east-east,window.lastWeiyangFrame.foot.north-north)<=epsilon,{east,north,epsilon},{timeout:24000});}
 finally{await page.keyboard.up('w');await page.keyboard.up('Shift');}
}
async function shot(name){await page.screenshot({path:path.join(output,name+'.jpg'),quality:82});const frame=await snap();result.checks.push({name,...frame});}
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:760,height:500}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text()+' @ '+m.location().url)});
 page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+r.url())});
 await page.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=undefined;document.addEventListener('goal-b-weiyang-frame',e=>window.lastWeiyangFrame=e.detail);});
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-weiyang-review.html');
 await page.waitForFunction(()=>window.lastWeiyangFrame?.draws>0,null,{timeout:45000});
 const expedition=async()=>{
  result.step='expedition';
  await walk(256,211.4);await walk(254,210.4);
  const targets=['alien-red-landing','alien-red-quarry','alien-garden-dome','alien-garden-isles','alien-signal-relay','alien-signal-observatory'];
  for(const target of targets){
    await page.keyboard.press('e');
    await page.waitForFunction(target=>window.lastWeiyangFrame.selectedTarget===target,target);
    assert.deepEqual((await snap()).gateStates,['locked','locked','locked']);
  }
  await shot('six-route-selector');
  for(const p of [[254,207.4],[251.5,205],[256,205],[260.5,205]]){
    await walk(...p);if(p[1]===205){await turn(Math.PI);await shot('expedition-'+p[0]);}
  }
 };
 if(process.argv.includes('--expedition-only')){
  await walk(260,256);await walk(260,253);await walk(256,253);await walk(256,218);await expedition();
 }else if(process.argv.includes('--canon')){
  // All route points are fixed local room coordinates; movement is only
  // native mouse drag, WASD, and elevator selection.
  const cabin=async(id,pe,pn,yaw,points)=>{
    result.step=id;
    const at=([x,n])=>[pe+Math.cos(yaw)*x-Math.sin(yaw)*n,pn+Math.sin(yaw)*x+Math.cos(yaw)*n];
    await walk(pe,pn);
    for(const point of points){await walk(...at(point));}
    await turn(Math.atan2(-Math.sin(yaw),Math.cos(yaw)));await shot(id);
    for(const point of [...points].reverse()){await walk(...at(point));}
    await walk(pe,pn);
  };
  const lift=async(target)=>{
    await walk(256,253);await walk(256,256,.12);
    await page.keyboard.press(({lower:'1',middle:'2',upper:'3'})[target]);
    await page.waitForFunction(target=>window.lastWeiyangFrame.deck===target&&window.lastWeiyangFrame.elevator.phase==='open',target,{timeout:24000});
    await walk(256,253);await shot('lift-'+target);
  };
  await walk(260,256);await walk(260,253);await walk(256,253);
  // Cross the lobby via its eastern arc, rather than through the car back wall.
  await walk(260,253);await walk(260,259);await walk(256,259);await walk(256,294);
  await cabin('docking',256,294,Math.PI*2,[[0,1],[0,6.8]]);
  await walk(256,259);await walk(252,259);await walk(252,256);await walk(218,256);
  await cabin('broadcast',218,256,Math.PI/2,[[0,.8],[1.7,.8],[1.7,3.3],[0,5.5]]);
  await walk(252,256);await walk(252,253);await walk(256,253);await walk(256,218);
  await expedition();
  for(const p of [[254,207.4],[254,210.4],[256,211.4],[256,218]])await walk(...p);
  await lift('lower');
  await walk(256,218);
  await cabin('reactor',256,218,Math.PI,[[0,1],[2,3.5],[2,6.7],[2,9.2]]);
  await walk(256,253);await walk(252,253);await walk(252,256);await walk(206,256);await turn(-Math.PI/2);await shot('lower-cargo');await walk(252,256);
  await walk(252,253);await walk(260,253);await walk(260,256);await walk(306,256);await turn(Math.PI/2);await shot('lower-maintenance');
  await walk(260,256);await walk(260,253);await lift('upper');
  await walk(260,253);await walk(260,259);await walk(256,259);await walk(256,294);
  await cabin('bridge',256,294,Math.PI*2,[[0,1],[0,5.8]]);
  await walk(256,259);await walk(260,259);await walk(260,256);await walk(294,256);
  await cabin('captain',294,256,3*Math.PI/2,[[0,1],[1.8,3],[1.8,8]]);
  await walk(260,256);await walk(260,253);await walk(252,253);await walk(252,256);await walk(206,256);await turn(-Math.PI/2);await shot('upper-observatory');
 }else{
 await shot('01-ring-life-mouth');const rooms=(await snap()).rooms;
 for(const room of rooms){
  result.step=room.id;
  await walk(room.approach.east,256);await walk(room.approach.east,room.approach.north);
  await turn(room.center.north>256?0:Math.PI);await shot('entry-'+room.id);
  await walk(room.center.east,room.center.north);await turn(Math.PI/2);await shot('room-'+room.id);
  await walk(room.approach.east,room.approach.north);await walk(room.approach.east,256);
 }
 await walk(294,256);await walk(256+4,256);await walk(256+3,253);await walk(256,253);await walk(256,256,.12);
 await shot('02-elevator-middle');result.step='lower ride';await page.keyboard.press('1');
 await page.waitForFunction(()=>window.lastWeiyangFrame.deck==='lower'&&window.lastWeiyangFrame.elevator.phase==='open',null,{timeout:24000});
 await shot('03-elevator-lower');await walk(256,253);await walk(256,218);await shot('04-lower-reactor-throat');
 await walk(256,256,.12);result.step='upper ride';await page.keyboard.press('3');
 await page.waitForFunction(()=>window.lastWeiyangFrame.deck==='upper'&&window.lastWeiyangFrame.elevator.phase==='open',null,{timeout:24000});
 await shot('05-elevator-upper');await walk(256,253);
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=String(error);if(page){try{await shot('failed')}catch{}}process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({source:result.source,status:result.status,step:result.step,checks:result.checks.map(({name,foot,deck,walked,blocked,draws,triangles})=>({name,foot,deck,walked,blocked,draws,triangles})),errors:result.errors,failure:result.failure}));}
