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
 // One rendered frame can rotate by up to 1.8 * .025 = .045 rad; a tighter
 // threshold is mathematically skippable on the capped frame clock.
 const delta=wrap(yaw-(await snap()).yaw);if(Math.abs(delta)<.05)return;
 const key=delta>0?'ArrowRight':'ArrowLeft';
 await page.keyboard.down(key);
 try{
  await page.waitForFunction(target=>Math.abs(Math.atan2(
   Math.sin(target-window.lastWeiyangFrame.yaw),Math.cos(target-window.lastWeiyangFrame.yaw)))<.05,
   yaw,{timeout:Math.ceil(Math.abs(delta)/1.8*1000+4500)});
 }finally{await page.keyboard.up(key);}
}
// The review movement caps each frame at 0.30 m while sprinting. A smaller
// tolerance can be skipped between frames and leave the held key walking into
// the next collision (the old bridge/reactor captures then ended at a wall).
async function walk(east,north,epsilon=.38){
 // Re-aim every few metres. At low frame rates even an accurate keyboard turn
 // can drift laterally enough to brush a narrow spoke if held for 30+ metres.
 for(let segment=0;segment<128;segment++){
  const from=(await snap()).foot,dx=east-from.east,dn=north-from.north,distance=Math.hypot(dx,dn);
  if(distance<=epsilon)return;
  const run=Math.min(3.5,distance),targetEast=from.east+dx*run/distance,targetNorth=from.north+dn*run/distance;
  await turn(Math.atan2(dx,dn));
  try{await page.keyboard.down('Shift');await page.keyboard.down('w');
   await page.waitForFunction(({east,north,epsilon})=>Math.hypot(window.lastWeiyangFrame.foot.east-east,window.lastWeiyangFrame.foot.north-north)<=epsilon,
    {east:targetEast,north:targetNorth,epsilon},{timeout:6000});
  }catch(error){const frame=await snap();throw new Error(`walk goal=(${east.toFixed(2)},${north.toFixed(2)}) segment=${segment} target=(${targetEast.toFixed(2)},${targetNorth.toFixed(2)}) actual=(${frame.foot.east.toFixed(2)},${frame.foot.north.toFixed(2)}) yaw=${frame.yaw.toFixed(3)}: ${error}`);
  }finally{await page.keyboard.up('w');await page.keyboard.up('Shift');}
 }
 throw Error(`walk failed to converge on ${east},${north}`);
}
async function shot(name){
 const prior=await page.locator('header,.pad,.lookpad,.decks,.panel').evaluateAll(elements=>elements.map(element=>element.style.visibility));
 await page.locator('header,.pad,.lookpad,.decks,.panel').evaluateAll(elements=>elements.forEach(element=>{element.style.visibility='hidden';}));
 try{await page.screenshot({path:path.join(output,name+'.jpg'),quality:82});}
 finally{await page.locator('header,.pad,.lookpad,.decks,.panel').evaluateAll((elements,visibility)=>elements.forEach((element,index)=>{element.style.visibility=visibility[index]??'';}),prior);}
 const frame=await snap();result.checks.push({name,...frame});
}
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:1280,height:800}});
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
  for(const p of [[253.2,210.4],[253.2,207.4],[251.5,205],[256,205],[260.5,205]]){
    await walk(...p);if(p[1]===205){await turn(Math.PI);await shot('expedition-'+p[0]);}
  }
 };
 if(process.argv.includes('--activity-smoke')){
  result.step='optional life activity interaction/replay/leave';
  const room=(id)=>snap().then(frame=>frame.rooms.find(value=>value.id===id));
  const state=(id)=>snap().then(frame=>frame.lifeActivities[id]?.state);
  for(const id of ['hydroponics','cargo']){
   const fixture=await room(id);assert.ok(fixture,`${id} room exists in the 13-space life band`);
   await walk(fixture.approach.east,fixture.approach.north);await walk(fixture.center.east,fixture.center.north);
   await page.keyboard.press('e');
   const key=id==='hydroponics'?'weiyang.hydroponics-flow':'weiyang.cargo-stowage';
   await page.waitForFunction(({key})=>window.lastWeiyangFrame.lifeActivities[key]?.state==='active',{key},{timeout:3000});
   if(id==='hydroponics'){
    for(const [valve,count] of [[0,1],[1,3],[2,2]]){await page.keyboard.press(`Digit${valve+1}`);for(let i=0;i<count;i++)await page.keyboard.press('ArrowUp');}
   }else{
    for(const [slot,item] of [[1,'z'],[2,'x'],[3,'c']]){await page.keyboard.press(`Digit${slot}`);await page.keyboard.press(item);}
   }
   await page.waitForFunction(({key})=>window.lastWeiyangFrame.lifeActivities[key]?.state==='success',{key},{timeout:5000});
   await shot(`activity-${id}-success`);
   await page.keyboard.press('e');
   await page.waitForFunction(({key})=>window.lastWeiyangFrame.lifeActivities[key]?.state==='active'&&window.lastWeiyangFrame.lifeActivities[key]?.progress===0,{key},{timeout:3000});
   // Leaving the room to its real spine is the cancel/retreat action; do not
   // route through the central elevator aperture merely to prove release.
   await walk(fixture.approach.east,fixture.approach.north);
   await page.waitForFunction(({key})=>window.lastWeiyangFrame.lifeActivities[key]?.state==='idle',{key},{timeout:5000});
   result.checks.push({activity:id,state:await state(key),leave:'released-to-idle'});
  }
  result.status='passed';
 }else if(process.argv.includes('--turn-smoke')){
  const before=(await snap()).yaw;
  await page.keyboard.down('ArrowRight');await page.waitForTimeout(750);await page.keyboard.up('ArrowRight');
  const after=(await snap()).yaw;result.turnSmoke={before,after};assert.notEqual(after,before);result.status='passed';
 }else if(process.argv.includes('--expedition-only')){
  await walk(260,256);await walk(260,253);await walk(256,253);await walk(256,218);await expedition();
 }else if(process.argv.includes('--canon')){
  // All route points are fixed local room coordinates; movement/turning uses
  // keyboard WASD/arrows and elevator selection (no pointer or mouse input).
  const cabin=async(id,pe,pn,yaw,points,cameraLocal=[0,1.15],cameraYaw=undefined)=>{
    result.step=id;
    const at=([x,n])=>[pe+Math.cos(yaw)*x-Math.sin(yaw)*n,pn+Math.sin(yaw)*x+Math.cos(yaw)*n];
    for(const point of points){await walk(...at(point));}
    // The previous snapshots stopped at the rear wall, so the close wall
    // filled the frame and hid the equipment. Re-stage at the clear entrance
    // threshold, facing into the complete room, for a useful room-wide view.
    await walk(...at(cameraLocal));
    await turn(cameraYaw??Math.atan2(-Math.sin(yaw),Math.cos(yaw)));await shot(id);
    for(const point of [...points].reverse()){await walk(...at(point));}
    await walk(pe,pn);
  };
  const lift=async(target)=>{
    await walk(256,253);await walk(256,256,.38);
    await page.keyboard.press(({lower:'1',middle:'2',upper:'3'})[target]);
    await page.waitForFunction(target=>window.lastWeiyangFrame.deck===target&&window.lastWeiyangFrame.elevator.phase==='open',target,{timeout:24000});
    await walk(256,253);await shot('lift-'+target);
  };
  await walk(260,256);await walk(260,253);await walk(256,253);
  // Cross the lobby via its eastern arc, rather than through the car back wall.
  await walk(260,253);await walk(260,259);await walk(256,259);await walk(256,294);
  await cabin('docking',256,294,Math.PI*2,[[0,1],[0,6.8]]);
  await walk(256,259);await walk(252,259);await walk(252,256);
  // Enter through the clear center aperture, then move laterally to the wide
  // starboard aisle before passing the broadcast console footprint.
  await walk(218.8,256);await walk(217.2,256);await walk(217.2,258.3);
  await cabin('broadcast',218,256,Math.PI/2,[[0,.8],[1.85,.8],[1.85,3.3]],[1.85,3.3],-Math.PI/2);
  await walk(252,256);await walk(252,253);await walk(256,253);await walk(256,218);
  await expedition();
  // Pass the console through its western service aisle. The x=254 centerline
  // clips its collision footprint with the 0.28 m capsule.
  for(const p of [[253.2,204.9],[253.2,207.4],[253.2,210.4],[256,211.4],[256,218]])await walk(...p);
  await lift('lower');
  await walk(256,218);
  // Stage at the reactor threshold, square to the core's service face. The
  // previous offset camera looked diagonally across the shell and made a
  // correct scene appear to be a blank bulkhead in the evidence.
  await cabin('reactor',256,218,Math.PI,[[0,1],[0,2.0]],[0,1.15],Math.PI);
  await walk(256,253);await walk(252,253);await walk(252,256);await walk(206,256);await turn(-Math.PI/2);await shot('lower-cargo');await walk(252,256);
  await walk(252,253);await walk(260,253);await walk(260,256);await walk(306,256);await turn(Math.PI/2);await shot('lower-maintenance');
  await walk(260,256);await walk(260,253);await lift('upper');
  await walk(260,253);await walk(260,259);await walk(256,259);await walk(256,294);
  await cabin('bridge',256,294,Math.PI*2,[[0,1],[0,2.0]],[0,2.0],-1.15);
  await cabin('bridge-side',256,294,Math.PI*2,[],[2.0,2.0],-1.15);
  await walk(256,259);await walk(260,259);await walk(260,256);await walk(294,256);
  await cabin('captain',294,256,3*Math.PI/2,[[0,1],[0,4.0],[2,4.0],[2,8.2]]);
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
 await walk(256,256,.38);result.step='upper ride';await page.keyboard.press('3');
 await page.waitForFunction(()=>window.lastWeiyangFrame.deck==='upper'&&window.lastWeiyangFrame.elevator.phase==='open',null,{timeout:24000});
 await shot('05-elevator-upper');await walk(256,253);
 }
 assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=String(error);if(page){try{await shot('failed')}catch{}}process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({source:result.source,status:result.status,step:result.step,turnSmoke:result.turnSmoke,checks:result.checks.map(({name,foot,deck,walked,blocked,draws,triangles})=>({name,foot,deck,walked,blocked,draws,triangles})),errors:result.errors,failure:result.failure}));}
