import assert from 'node:assert/strict';
import {mkdir,rm,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('../',import.meta.url)),sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const mode=process.argv[2]==='mobile'?'mobile':process.argv[2]==='tavern'?'tavern':process.argv[2]==='domestic'?'domestic':process.argv[2]==='journey'?'journey':'desktop';
const out=resolve(root,'.evidence/c-r30-deep-review-'+sha.slice(0,8)+'-'+mode+(process.argv[3]?'-'+process.argv[3]:'')),cache=resolve(out,'.vite-cache');
await mkdir(out,{recursive:true});
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0;overflow:hidden;background:#161e27}button{font:16px sans-serif;background:#403729;color:#fff3dc;border:1px solid #9e8e75;border-radius:5px}</style><script type="module" src="/tools/fixtures/town-c-r30-deep-review.ts"></script>';
const server=await createServer({configFile:false,root,publicDir:false,cacheDir:cache,resolve:{dedupe:['three']},plugins:[{name:'deep-r30-review',configureServer(vite){vite.middlewares.use('/deep-r30-review',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(html)})}}],server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;const result={sha,mode,scope:'review fixture; real C/C2 host, geometry, camera and browser inputs; not production Presence or real phone',errors:[],views:{},passed:false};
try{
 await server.listen();
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 const page=await browser.newPage(mode==='mobile'?{viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true}:{viewport:{width:1280,height:720},deviceScaleFactor:1});
 page.on('pageerror',e=>result.errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/deep-r30-review',{waitUntil:'networkidle',timeout:25000});
 await page.waitForFunction(()=>window.deepReview?.inspect().frames>2);
 for(const name of mode==='mobile'?['open','corridor1','palaceArena']:mode==='tavern'?['tavernEntry','tavernBar','tavernHearth']:mode==='domestic'?['homeMeal','homeLoom','forgeYard']:mode==='journey'?[]:['sealed','open','corridor1','city','corridor2','palace','palaceArena']){
  assert.equal(await page.evaluate(n=>window.deepReview.setView(n),name),true,name);
  await page.evaluate(()=>window.deepReview.reset());
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
  result.views[name]=await page.evaluate(()=>window.deepReview.inspect());
  await page.screenshot({path:resolve(out,name+'.jpg'),type:'jpeg',quality:82});
 }
 if(mode==='tavern'){
  assert.equal(await page.evaluate(()=>window.deepReview.setView('tavernEntry')),true);
  const start=await page.evaluate(()=>window.deepReview.inspect());
  for(let i=0;i<14;i++)await page.keyboard.press('w');
  const inside=await page.evaluate(()=>window.deepReview.inspect());
  for(let i=0;i<14;i++)await page.keyboard.press('s');
  const back=await page.evaluate(()=>window.deepReview.inspect());
  assert.equal(back.rejected,start.rejected);assert.ok(back.trustedKeys-start.trustedKeys>=28);
  assert.ok(Math.hypot(inside.foot.east-start.foot.east,inside.foot.north-start.foot.north)>5.5);
  assert.ok(Math.hypot(back.foot.east-start.foot.east,back.foot.north-start.foot.north)<.01);
  result.tavernWalk={start,inside,back};
  await page.evaluate(()=>window.deepReview.reset());
 }
 if(mode==='journey'){
  // Start at the registered second-mine exit exactly ONCE. Every later
  // foot is produced by the existing movement/accepted seam host.
  assert.equal(await page.evaluate(()=>window.deepReview.setView('open')),true);
  const checkpoints={};result.journey=checkpoints;
  const record=async(name)=>{
   const s=await page.evaluate(()=>window.deepReview.inspect());checkpoints[name]=s;
   console.log(name,JSON.stringify({foot:s.foot,steps:s.steps,transfers:s.transfers,rejected:s.rejected}));
   assert.equal(s.rejected,0,name);
   await page.screenshot({path:resolve(out,name+'.jpg'),type:'jpeg',quality:82});
   return s;
  };
  const start=await record('second-mine-exit');
  const walk=async(m,back=false)=>{for(let i=0;i<m/2;i++)await page.keyboard.press(back?'Shift+s':'Shift+w')};
  await page.keyboard.press('e');await walk(134);await record('city-mouth');
  await page.keyboard.press('e');await walk(178);await record('city-exit');
  await page.keyboard.press('e');await walk(120);await record('palace-mouth');
  await page.keyboard.press('e');const palace=await record('palace-entry');
  assert.ok(palace.foot.domainId.includes('palace')||palace.foot.domainId.includes('minus190'));
  await page.keyboard.press('e');await walk(120,true);await page.keyboard.press('e');
  await walk(178,true);await page.keyboard.press('e');await walk(134,true);await page.keyboard.press('e');
  const back=await record('second-mine-return');
  assert.equal(back.foot.domainId,start.foot.domainId);
  assert.ok(Math.hypot(back.foot.east-start.foot.east,back.foot.north-start.foot.north)<.02);
  assert.equal(back.transfers-start.transfers,8);assert.ok(back.trustedKeys-start.trustedKeys>=440);
  assert.deepEqual(result.errors,[]);result.passed=true;
 }else{
 await page.evaluate(()=>window.deepReview.setView('open'));
 if(mode==='mobile'){await page.getByRole('button',{name:'穿过层界'}).tap();await page.getByRole('button',{name:'前进'}).tap()}
 else {await page.keyboard.press('e');await page.keyboard.press('w')}
 result.input=await page.evaluate(()=>window.deepReview.inspect());
 assert.equal(result.input.transfers,1);assert.ok(result.input.steps>=5);assert.equal(result.input.rejected,0);
 assert.ok(mode==='mobile'?result.input.trustedTaps>=2:result.input.trustedKeys>=2);
 assert.ok(result.input.foot.domainId.endsWith('minus140-to-minus165'));
 assert.deepEqual(result.errors,[]);result.passed=true;
 }
}finally{await browser?.close().catch(()=>{});await server.close();await rm(cache,{recursive:true,force:true});await writeFile(resolve(out,'review.json'),JSON.stringify(result,null,2));}
console.log(JSON.stringify(result,null,2));
