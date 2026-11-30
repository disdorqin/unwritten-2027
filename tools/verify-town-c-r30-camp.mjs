import assert from 'node:assert/strict';
import {mkdir,rm,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('../',import.meta.url)),out=resolve(root,process.argv[2]==='pump-walk'?'.evidence/c-r30-pump-walk':process.argv[2]==='pump'?'.evidence/c-r30-pump-house':process.argv[2]==='crystal-spur'?'.evidence/c-r30-crystal-spur':process.argv[2]==='crystal-detail'?'.evidence/c-r30-crystal-detail':process.argv[2]==='returnreloc'?'.evidence/c-r30-return-relocation':process.argv[2]==='tutorial'?'.evidence/c-r30-tutorial':process.argv[2]==='water'?'.evidence/c-r30-water-readout':process.argv[2]==='terminal'?'.evidence/c-r30-terminal':process.argv[2]==='crouch'?'.evidence/c-r30-crouch':process.argv[2]==='bank'?'.evidence/c-r30-deep-bank':process.argv[2]==='shallow'?'.evidence/c-r30-shallow':process.argv[2]==='creaturepose'?'.evidence/c-r30-creature-poses':process.argv[2]==='creature'?'.evidence/c-r30-creatures':process.argv[2]==='ore'?'.evidence/c-r30-ore':process.argv[2]==='railcargo'?'.evidence/c-r30-rail-cargo':process.argv[2]==='railrepair'?'.evidence/c-r30-rail-repair':process.argv[2]==='mainline'?'.evidence/c-r30-mainline':process.argv[2]==='return'?'.evidence/c-r30-return-bay':process.argv[2]==='annex'?'.evidence/c-r30-support-annex':process.argv[2]==='thinwall'?'.evidence/c-r30-thinwall':process.argv[2]==='workbay'?'.evidence/c-r30-workbay':process.argv[2]==='workface'?'.evidence/c-r30-workface':process.argv[2]==='gallery'?'.evidence/c-r30-gallery':process.argv[2]==='crystal'?'.evidence/c-r30-crystal-host':process.argv[2]==='deep'?'.evidence/c-r30-interlayer':process.argv[2]==='lift'?'.evidence/c-r30-lift':'.evidence/c-r30-camp')+(process.argv[3]?'-'+process.argv[3]:''),cache=resolve(out,'.vite-cache');
await mkdir(out,{recursive:true});
const fixture=['crystal','crystal-detail','crystal-spur'].includes(process.argv[2])?'town-c-r30-crystal-host-review.ts':'town-c-r30-camp-review.ts';
const html='<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0;overflow:hidden;background:#1c232a}</style><script type="module" src="/tools/fixtures/'+fixture+'"></script>';
const server=await createServer({configFile:false,root,publicDir:false,cacheDir:cache,resolve:{dedupe:['three']},plugins:[{name:'camp-r30-review',configureServer(vite){vite.middlewares.use('/camp-r30-review',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(html)})}}],server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;const result={scope:'real mounted mine host and local movement query, review camera light only, not live Presence or device performance',errors:[],views:{},passed:false};
try{
 await server.listen();browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:.8,hasTouch:true});page.on('pageerror',e=>result.errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/camp-r30-review',{waitUntil:'networkidle'});await page.waitForFunction(()=>window.campR30?.inspect().frames>2);
if(process.argv[2]==='pump-walk'){
  const state=()=>page.evaluate(()=>window.campR30.inspect());
  assert.ok(await page.evaluate(()=>window.campR30.startPumpWalk()));
  result.pumpWalk={legs:[]};
  const go=async(role)=>{
   const plan=await page.evaluate(role=>window.campR30.planPumpWalk(role),role);assert.ok(plan,role+' no route');
   await page.keyboard.down('w');
   try{
    const traversal=await page.evaluate(plan=>{
     for(const p of plan.points){const f=window.campR30.inspect().acceptedFoot,d=Math.hypot(p.east-f.east,p.north-f.north);if(d<1e-6)continue;
      if(!window.campR30.aimPumpWalk(p.east,p.north,p.height+1.67)||!window.campR30.pumpWalkAdvance(d))return {ok:false,p,f,d,state:window.campR30.inspect()};}
     return {ok:window.campR30.aimPumpWalk(plan.aim.east,plan.aim.north,plan.aim.height)};
    },plan);assert.ok(traversal.ok,role+' blocked '+JSON.stringify(traversal));
   }finally{await page.keyboard.up('w')}
   const s=await state();assert.equal(s.rejected,0);result.pumpWalk.legs.push({role,foot:s.acceptedFoot,walked:s.walked,steps:s.pumpWalkSteps,prompt:s.pumpPrompt?.role});
   console.log('pump continuous',role,s.walked,s.pumpWalkSteps,s.pumpPrompt?.role);
   await page.screenshot({path:resolve(out,role+'-'+result.pumpWalk.legs.length+'.jpg'),type:'jpeg',quality:82});
  };
  await go('journal');assert.equal((await state()).pumpPrompt?.role,'journal');await page.keyboard.press('e');assert.deepEqual((await state()).pump.journalReaders,['review-pump-player']);
  await go('pump');assert.equal((await state()).pumpPrompt?.role,'pump');await page.keyboard.down('Space');await page.waitForTimeout(10800);await page.keyboard.up('Space');await page.waitForFunction(()=>window.campR30.inspect().pump.stage==='jammed');
  await go('open-cover');assert.equal((await state()).pumpPrompt?.role,'open-cover');await page.keyboard.press('e');assert.equal((await state()).pump.stage,'cover-open');
  await go('strike-blockage');for(let i=0;i<3;i++)await page.keyboard.press('e');assert.equal((await state()).pump.stage,'blockage-cleared');
  await go('reset-lever');await page.keyboard.press('e');assert.equal((await state()).pump.repairedJams,1);
  await go('entry');const s=await state();assert.equal(s.pumpPrompt,undefined);assert.ok(s.walked>240&&s.trustedW>0);result.pumpWalk.final=s;assert.deepEqual(result.errors,[]);result.passed=true;
 }else{
for(const name of process.argv[2]==='pump'?['pump-journal','pump-machine']:process.argv[2]==='crystal-spur'?['monkey-seat','monkey-empty','west-join','west-approach','west-bend','west-end','quay-edge','rear-stop']:process.argv[2]==='crystal-detail'?['entry','vestibule','grove','returnlever','forest','overlook','quay','far']:process.argv[2]==='returnreloc'?['returnreloc-join','returnreloc-corridor','returnreloc-dock']:process.argv[2]==='tutorial'?['tutorial-cart-start','tutorial-cart-end','tutorial-pickaxe-ready','tutorial-pickaxe-taken']:process.argv[2]==='water'?['water-high','water-mid','water-low','water-pending']:process.argv[2]==='terminal'?['terminal-camp-empty','terminal-gate-loaded','terminal-gate-empty','terminal-gate-pending','rail-gate']:process.argv[2]==='crouch'?['crouchshore','crouchcamp','crouchinside']:process.argv[2]==='bank'?['bankwest','bankbench','bankwater','bankeast','bankbypass','retreatwest','retreateast']:process.argv[2]==='shallow'?['shallowentry','shallowdesk','shallowrack','shallowturn','shallowbench','shallowbarrels','shallowexit']:process.argv[2]==='creaturepose'?['creature-90-A-01-action','creature-90-B-04-action','creature-90-C-02-action','creature-90-D-03-action']:process.argv[2]==='creature'?['creature-90-A-01','creature-90-A-05','creature-90-B-04','creature-90-C-02','creature-90-D-01','creature-90-D-03']:process.argv[2]==='ore'?['ore-1','ore-2','ore-3','ore-4','ore-5','ore-1-cracked','ore-1-open']:process.argv[2]==='railcargo'?['rail-cargo-camp','rail-cargo-curve','rail-cargo-gate']:process.argv[2]==='railrepair'?['rail-damage-sleepers','rail-damage-gauge','rail-damage-turnout-rust','rail-sleepers','rail-gauge','rail-turnout-rust']:process.argv[2]==='mainline'?['miner-prep','rail-camp','rail-sleepers','rail-gauge','rail-curve','rail-turnout-rust','rail-turnout','rail-gate']:process.argv[2]==='return'?['returnapproach','returnstand','returnbell']:process.argv[2]==='annex'?['annexentry','annexbunk','annexmap','annexrear','annexsupply','annexreturn']:process.argv[2]==='thinwall'?['pocketclosed','pocketopen','shortcutclosed','shortcutopen','baycart']:process.argv[2]==='workbay'?['bayentry','baycart','baywreck','baydesk']:process.argv[2]==='workface'?['workface','workface-sort','workface-timber']:process.argv[2]==='gallery'?['gallery','collapse','mainshaft','oldsupports','deeptrack']:process.argv[2]==='crystal'?['entry','forest','overlook','quay','far']:process.argv[2]==='deep'?['deep-upper','deep-bore','deep-lower','deep-docked']:process.argv[2]==='lift'?['lift-upper','lift-mid','lift-deep','wreck']:['entry','hearth','dorm','canteen','memorial','exit']){
  assert.ok(await page.evaluate(name=>window.campR30.setView(name),name),name+' blocked');
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  result.views[name]=await page.evaluate(()=>window.campR30.inspect());
  await page.screenshot({path:resolve(out,name+'.jpg'),type:'jpeg',quality:82});
 }
 if(process.argv[2]==='mainline'){
  assert.ok(await page.evaluate(()=>window.campR30.setView('miner-prep')),'miner prep interaction view blocked');
  await page.waitForTimeout(100);
  const hud=page.locator('#miner-prep-review-hud');
  await assert.doesNotReject(()=>hud.waitFor({state:'visible'}));
  await page.keyboard.press('e');
  assert.equal((await page.evaluate(()=>window.campR30.inspect())).minerPrep?.status,'active','E starts the candidate review activity');
  await page.keyboard.press('2');
  let prepState=(await page.evaluate(()=>window.campR30.inspect())).minerPrep;
  assert.equal(prepState?.step,0,'wrong item is rejected and resets the sequence');
  assert.match(prepState?.message??'',/顺序不对/);
  await page.keyboard.press('1');await page.keyboard.press('2');await page.keyboard.press('3');
  prepState=(await page.evaluate(()=>window.campR30.inspect())).minerPrep;
  assert.equal(prepState?.status,'success','normal keyboard input completes boots/lamp/pick sequence');
  assert.match(await hud.innerText(),/准备完成/);
  await page.screenshot({path:resolve(out,'miner-prep-complete.jpg'),type:'jpeg',quality:88});
  await page.keyboard.press('r');
  assert.equal((await page.evaluate(()=>window.campR30.inspect())).minerPrep?.status,'idle','R resets for repeat play');
  await page.keyboard.press('e');await page.keyboard.press('Escape');
  prepState=(await page.evaluate(()=>window.campR30.inspect())).minerPrep;
  assert.equal(prepState?.status,'idle','Escape cancels the activity');
  assert.match(prepState?.message??'',/准备已取消/);
  result.minerPrepInteraction={wrongItemRejected:true,sequence:'boots/lamp/pick',repeat:true,cancel:true,hud:await hud.innerText()};
 }
 if(process.argv[2]==='crystal'){
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-15')),'AX02 crystal observation view blocked');
  const hud=page.locator('#crystal-observation-review-hud');await hud.waitFor({state:'visible'});
  await page.locator('#crystal-observation-touch-controls button[data-action="e"]').tap();
  let obs=await page.evaluate(()=>window.campR30.inspect());
  assert.deepEqual(obs.observed,['15'],'touch record button records the directly aimed supported crystal target');
  await page.keyboard.press('2');await page.keyboard.press('e');
  obs=await page.evaluate(()=>window.campR30.inspect());
  assert.equal(obs.observation,'not-aimed','the selected but off-axis crystal is rejected');
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-16')),'second AX02 target view blocked');
  await page.keyboard.press('e');
  obs=await page.evaluate(()=>window.campR30.inspect());assert.deepEqual(obs.observed,['15','16']);
  assert.match(await hud.innerText(),/2\/3 已记录/);
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-17')),'third AX02 target view blocked');
  await page.locator('#crystal-observation-touch-controls button[data-action="e"]').tap();
  obs=await page.evaluate(()=>window.campR30.inspect());assert.deepEqual(obs.observed,['15','16','17']);
  assert.match(await hud.innerText(),/3\/3 已记录/);
  await page.screenshot({path:resolve(out,'observation-15-16-17-complete.jpg'),type:'jpeg',quality:88});
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-off-target')),'AX02 off-axis validation view blocked');
  await page.keyboard.press('e');obs=await page.evaluate(()=>window.campR30.inspect());
  assert.equal(obs.observation,'not-aimed','incorrect view target does not record selected crystal');
  await page.locator('#crystal-observation-touch-controls button[data-action="escape"]').tap();
  assert.equal((await page.evaluate(()=>window.campR30.inspect())).view,'entry','touch exit returns to the mine route');
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-15')),'AX02 replay entry blocked');
  await page.keyboard.press('r');obs=await page.evaluate(()=>window.campR30.inspect());
  assert.deepEqual(obs.observed,[],'local R reset clears all observed indicators');
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-15')),'AX02 replay target blocked');
  await page.keyboard.press('e');await page.keyboard.press('2');
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-16')),'AX02 replay second target blocked');await page.keyboard.press('e');
  assert.ok(await page.evaluate(()=>window.campR30.setView('observation-17')),'AX02 replay third target blocked');await page.keyboard.press('e');
  obs=await page.evaluate(()=>window.campR30.inspect());assert.deepEqual(obs.observed,['15','16','17'],'the full observation loop can be repeated');
  result.crystalObservationInteraction={observed:['15','16','17'],offAxisRejected:true,touchEntry:true,exit:true,cancel:true,replay:true,hud:await hud.innerText()};
 }
 if(process.argv[2]==='pump'){
  const view=name=>page.evaluate(name=>window.campR30.setView(name),name);
  const state=()=>page.evaluate(()=>window.campR30.inspect());
  assert.ok(await view('pump-journal'),'pump journal view blocked');
  const hud=page.locator('#pump-house-review-hud');await hud.waitFor({state:'visible'});
  assert.equal((await state()).pumpPrompt?.role,'journal');
  await page.keyboard.press('e');assert.deepEqual((await state()).pump.journalReaders,['review-pump-player']);
  await view('pump-cover');await page.keyboard.press('e');assert.equal((await state()).pump.stage,'running','cover cannot open before jam');
  const jam=async()=>{await view('pump-machine');assert.equal((await state()).pumpPrompt?.role,'pump');await page.keyboard.down('Space');await page.waitForTimeout(10800);await page.keyboard.up('Space');await page.waitForFunction(()=>window.campR30.inspect().pump.stage==='jammed',undefined,{timeout:3000});};
  const repair=async()=>{await view('pump-cover');assert.equal((await state()).pumpPrompt?.role,'open-cover');await page.keyboard.press('e');assert.equal((await state()).pump.stage,'cover-open');await view('pump-debris');assert.equal((await state()).pumpPrompt?.role,'strike-blockage');for(let i=1;i<=3;i++){await page.keyboard.press('e');assert.equal((await state()).pump.repairHits,i)}assert.equal((await state()).pump.stage,'blockage-cleared');await view('pump-reset');assert.equal((await state()).pumpPrompt?.role,'reset-lever');await page.keyboard.press('e');assert.equal((await state()).pump.stage,'running');};
  await jam();await page.screenshot({path:resolve(out,'pump-jammed.jpg'),type:'jpeg',quality:88});await repair();assert.equal((await state()).pump.repairedJams,1);
  await jam();await repair();assert.equal((await state()).pump.repairedJams,2,'complete maintenance loop is repeatable');
  await page.screenshot({path:resolve(out,'pump-repaired-twice.jpg'),type:'jpeg',quality:88});
  await page.keyboard.press('r');assert.equal((await state()).pump.repairedJams,0,'R resets only the review candidate state');
  await page.keyboard.press('Escape');assert.equal((await state()).view,'entry','Escape leaves the local activity');
  result.pumpHouseInteraction={journal:true,wrongOrderRejected:true,holdToJam:true,repair:'open-cover/three-strikes/reset-lever',repeatedCycles:2,reset:true,cancel:true,hud:await hud.innerText()};
 }
 await page.evaluate(()=>{window.campR30.setView('entry');window.campR30.reset()});
 if(process.argv[2]==='mainline')assert.equal(await page.locator('#miner-prep-review-hud').evaluate(el=>getComputedStyle(el).display),'none','candidate interaction prompt is hidden outside its local review view');
 if(process.argv[2]==='crystal')assert.equal(await page.locator('#crystal-observation-review-hud').evaluate(el=>getComputedStyle(el).display),'none','candidate interaction prompt is hidden outside its local review view');
 if(process.argv[2]==='pump')assert.equal(await page.locator('#pump-house-review-hud').evaluate(el=>getComputedStyle(el).display),'none','candidate pump prompt is hidden outside its local review view');
 await page.keyboard.down('w');assert.ok(await page.evaluate(()=>window.campR30.step(1)));await page.keyboard.up('w');
 await page.waitForTimeout(1200);result.walk=await page.evaluate(()=>window.campR30.inspect());
 assert.ok(result.walk.walked>2.69&&result.walk.trustedW>0&&result.walk.rejected===0);assert.deepEqual(result.errors,[]);result.passed=true;
 }
}finally{await browser?.close().catch(()=>{});await server.close();await rm(cache,{recursive:true,force:true});await writeFile(resolve(out,'review.json'),JSON.stringify(result,null,2));}
console.log(JSON.stringify(result,null,2));
