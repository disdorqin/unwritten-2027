import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=path.resolve(process.argv[2]??'.evidence/goal-b-garden-browser');
const room=process.argv.includes('--isles')?'isles':'dome';
const canonical=process.argv.includes('--ga21');
const glideOnly=process.argv.includes('--glide-only');
const observeOnly=process.argv.includes('--observe-only');
if(observeOnly&&(!canonical||room!=='dome'))throw Error('--observe-only requires canonical dome');
if(glideOnly&&(!canonical||room!=='isles'))throw Error('--glide-only requires --isles --ga21');
await mkdir(output,{recursive:true});
const require=createRequire(path.join(root,'package.json'));
const voxelRequire=createRequire(path.join(root,'tools/voxel-tavern/package.json'));
const {createServer}=await import(pathToFileURL(path.join(path.dirname(voxelRequire.resolve('vite/package.json')),'dist/node/index.js')));
const {chromium}=require('playwright');
let server,browser,page;
const result={glideOnly,source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),room,fixture:!canonical,status:'failed',errors:[],checks:[]};
const snap=()=>page.evaluate(()=>window.lastGardenFrame);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
async function turn(yaw){
 const delta=wrap(yaw-(await snap()).yaw);if(Math.abs(delta)<.05)return;
 const key=delta>0?'ArrowRight':'ArrowLeft';await page.keyboard.down(key);
 try{await page.waitForFunction(target=>Math.abs(Math.atan2(Math.sin(target-window.lastGardenFrame.yaw),Math.cos(target-window.lastGardenFrame.yaw)))<.05,yaw,{timeout:Math.ceil(Math.abs(delta)/1.8*1000+4500)});}
 finally{await page.keyboard.up(key);}
}
// Sprint motion advances in 0.5 m frame steps (10 m/s × 50 ms cap), so a
// sub-frame tolerance can never be observed and the held key runs away for
// the full timeout. Use one legal frame of tolerance, then retarget.
async function walk(east,north,epsilon=.52,run=true){
 if(!run)epsilon=Math.max(epsilon,.22); // 4.2 m/s × 50 ms is one 0.21 m frame.
 const from=(await snap()).foot;const distance=Math.hypot(east-from.east,north-from.north);if(distance<=epsilon)return;
 // Native pointer quantization cannot hold sub-decimetre accuracy over hundreds
 // of metres. Retarget every 3 m so a small heading tolerance cannot accumulate
 // enough cross-track error to miss a collision-safe terrain waypoint.
 if(distance>3){const segments=Math.ceil(distance/3);for(let i=1;i<=segments;i++)await walk(from.east+(east-from.east)*i/segments,from.north+(north-from.north)*i/segments,epsilon,run);return;}
 await turn(Math.atan2(east-from.east,north-from.north));
 try{
  if(run)await page.keyboard.down('Shift');await page.keyboard.down('w');
  await page.waitForFunction(({east,north,epsilon})=>Math.hypot(window.lastGardenFrame.foot.east-east,window.lastGardenFrame.foot.north-north)<=epsilon,{east,north,epsilon},{timeout:40000});
 }catch(error){const frame=await snap();throw new Error(`walk goal=(${east.toFixed(2)},${north.toFixed(2)}) from=(${from.east.toFixed(2)},${from.north.toFixed(2)}) actual=(${frame.foot.east.toFixed(2)},${frame.foot.north.toFixed(2)}) yaw=${frame.yaw.toFixed(3)} rejected=${frame.rejected}: ${error}`);
 }finally{await page.keyboard.up('w');await page.keyboard.up('Shift');}
}
async function shot(name){const header=page.locator('header');await header.evaluate(el=>{el.style.visibility='hidden'});try{await page.screenshot({path:path.join(output,name+'.jpg'),quality:80});}finally{await header.evaluate(el=>{el.style.visibility=''});}result.checks.push({name,...await snap()});}
try{
 server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0},logLevel:'warn'});await server.listen();
 browser=await chromium.launch({executablePath:process.env.SKY_CITY_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-gl=angle','--use-angle=d3d11']});
 page=await browser.newPage({viewport:{width:760,height:500}});
 page.on('pageerror',e=>result.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text()+' @ '+m.location().url)});
 page.on('response',r=>{if(r.status()>=400)result.errors.push(r.status()+' '+r.url())});
 await page.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=undefined;document.addEventListener('goal-b-garden-frame',e=>window.lastGardenFrame=e.detail);});
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/tools/voxel-tavern/goal-b-floating-garden-review.html?room='+room+(canonical?'&terrain=ga21':'')+(glideOnly?'&inspect=glide':observeOnly?'&inspect=greenhouse':''),{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>window.lastGardenFrame?.draws>0,null,{timeout:45000});await shot('01-entry');
 if(canonical){assert.equal((await snap()).fixture,false);assert.equal((await snap()).terrainRevision,'ga21-terrain-v1');assert.equal((await snap()).terrainSeed,20270102);}
 if(observeOnly){
  result.step='local-ecology';
  const {route,stations}=await page.evaluate(()=>({route:window.goalBGardenCanonicalRoute,stations:window.lastGardenFrame.observationStations}));
  const nearest=(p,start=0)=>{let best=start,d=Infinity;for(let i=start;i<route.length;i++){const s=Math.hypot(route[i].east-p.east,route[i].north-p.north);if(s<d){best=i;d=s;}}return best;};
  for(const s of stations.slice(0,2)){await walk(s.east,s.north,.52,false);await page.keyboard.press('e');await shot('observation-'+s.id);}
  assert.equal((await snap()).observation.count,2);
  const start=nearest(stations[1]),end=nearest(stations[2],start);
  // Follow the original polyline without crossing any skipped turn.
  let p=route[start];await walk(p.east,p.north);
  let prev;
  for(let i=start+1;i<=end;i++){
   const a=route[i-1],b=route[i],dir=Math.sign(b.east-a.east)+','+Math.sign(b.north-a.north);
   if(prev!==undefined&&dir!==prev)await walk(a.east,a.north);
   prev=dir;
  }
  await walk(stations[2].east,stations[2].north);await page.keyboard.press('e');await shot('observation-crystal');
  assert.equal((await snap()).observation.complete,true);
  await page.keyboard.press('r');await page.waitForFunction(()=>window.lastGardenFrame.observation.count===0);await shot('observation-reset');
  await page.keyboard.press('e');await page.waitForFunction(()=>window.lastGardenFrame.observation.count===1);await shot('observation-repeat');
 }else if(process.argv.includes('--movement-smoke')){
  result.step='movement-smoke';
  await walk(70,64, .52, false);await shot('movement-east');
  await walk(70,70, .52, false);await shot('movement-north');
 }else if(room==='dome'&&canonical){
  result.step='canonical-dome-route';
  const {route,anchors}=await page.evaluate(()=>({route:window.goalBGardenCanonicalRoute,anchors:window.goalBGardenAnchors}));
  assert.ok(Array.isArray(route)&&route.length>2,'real GA21 route samples are mounted');
  const nearest=(point,start=0,limit=1.5)=>{
   let best=start,distance=Infinity;
   for(let i=start;i<route.length;i++){const d=Math.hypot(route[i].east-point.east,route[i].north-point.north);if(d<distance){best=i;distance=d;}}
   assert.ok(distance<=limit,`frozen POI is within the declared route apron (${distance.toFixed(2)}m)`);return best;
  };
  const compress=(points)=>{
   if(points.length<3)return points;
   const out=[points[0]];let previous=null;
   for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=Math.round(b.east-a.east),dn=Math.round(b.north-a.north),dir=`${dx},${dn}`;
    if(previous!==null&&dir!==previous)out.push(a);
    previous=dir;
   }
   out.push(points.at(-1));return out;
  };
  let at=0;
  const go=async(index,label)=>{
   for(const p of compress(route.slice(at,index+1))){
    try{await walk(p.east,p.north,.52,true);}
    catch(error){result.routeFailure={target:p,from:await snap(),index:at,to:index,label};throw error;}
   }
   at=index;await shot(label);
  };
  await go(nearest(anchors.greenhouse),'02-greenhouse-entry-ga21');
  await turn(Math.PI/2);await shot('03-greenhouse-interior-ga21');
  await turn(0);await shot('04-greenhouse-aisle-ga21');
  // The frozen root sculpture center is intentionally collidable; use its
  // existing 14 m outer-ring route as the reachable observation point.
  const garden=nearest(anchors.crystalRootGarden,at,15);
  await go(garden,'05-crystal-root-garden-ga21');
  await go(route.length-1,'06-return-ga21');
 }else if(room==='dome'){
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
  if(!glideOnly){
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
  }else{assert.equal((await snap()).launchInspect,true);}
  result.step='glide';
  await walk(launch.east,launch.north,.10,false);await turn(launch.heading);await shot('04-glide-lip');
  await page.keyboard.press('e');await page.waitForFunction(()=>window.lastGardenFrame.airborne===true,null,{timeout:5000});
  try{
   if(!canonical)await page.keyboard.down('s');
   await page.waitForFunction(()=>window.lastGardenFrame.flight?.phase==='glide',null,{timeout:5000});await shot('05-gliding');
   if(canonical){
    // Read the actual player's distance; no position injection or artificial
    // aim correction. Use the existing S input only at the guided approach.
    await page.waitForFunction(()=>Math.hypot(window.lastGardenFrame.foot.east-380,window.lastGardenFrame.foot.north-360)<=11,null,{timeout:20000});
    result.brakeInputAt=await snap();
    await page.keyboard.down('s');
   }
   await page.waitForFunction(()=>window.lastGardenFrame.flight?.phase==='landed',null,{timeout:20000});
  }finally{await page.keyboard.up('s');}
  const landed=await snap();assert.equal(landed.flight.recovered,false);
  result.landingErrorMetres=Math.hypot(landed.foot.east-380,landed.foot.north-360);
  assert.equal(landed.flight.touchdown,'soft');
  if(canonical){assert.equal(landed.practice.count,3);assert.equal(landed.practice.complete,true);}
  await shot('06-glide-landed');
  assert.ok(result.landingErrorMetres<=(canonical?3.5:15),'actual input reaches the frozen landing disk (GA21) or legacy flat apron (fixture)');
  if(!glideOnly){
    result.step='return';
    await walk(400,340);await walk(400,70);await walk(80,70);await walk(80,64);
  }
 }
 if(!glideOnly){await turn(Math.PI);await shot('07-return');}assert.deepEqual(result.errors,[]);result.status='passed';
}catch(error){result.failure=String(error);if(page){try{await shot('failed')}catch{}}process.exitCode=1;}
finally{if(browser)await browser.close();if(server)await server.close();await writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({source:result.source,room,result:result.status,step:result.step,checks:result.checks.map(({name,foot,walked,rejected,flight})=>({name,foot,walked,rejected,flight:flight&&{phase:flight.phase,recovered:flight.recovered,horizontalMetres:flight.horizontalMetres}})),errors:result.errors,failure:result.failure}));}
