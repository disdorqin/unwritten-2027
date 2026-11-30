import assert from 'node:assert/strict';
import {mkdir,rm,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('../',import.meta.url)),out=resolve(process.argv[2]??'.evidence/goal-a-ca02-palace'),cache=resolve(out,'.vite-cache');
await mkdir(out,{recursive:true});
const html='<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>body{margin:0;overflow:hidden;background:#202731}</style><script type="module" src="/tools/fixtures/goal-a-palace-ca02-review.ts"></script>';
const server=await createServer({configFile:false,root,publicDir:false,cacheDir:cache,resolve:{dedupe:['three']},plugins:[{name:'palace-ca02-review',configureServer(vite){vite.middlewares.use('/palace-ca02-review',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(html)})}}],server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;const report={scope:'review-only faithful D palace snapshot + A-owned sibling props; not production scene/authority',errors:[],views:{},passed:false};
try{
 await server.listen();browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:.8});page.on('pageerror',e=>report.errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/palace-ca02-review',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>window.palaceCa02Review?.inspect().frames>2);
 const sites=await page.evaluate(()=>window.palaceCa02Review.inspect().sites);assert.equal(sites,8);
 for(const id of ['ca02-palace-barrel-west','ca02-palace-crate-west','ca02-palace-column-west','ca02-palace-bracket-east','ca02-palace-shelf-west','ca02-palace-torch-east']){
  assert.ok(await page.evaluate(id=>window.palaceCa02Review.setView(id),id),id+' unsupported view');
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  report.views[id]=await page.evaluate(()=>window.palaceCa02Review.inspect());
  const shot=await page.screenshot({path:resolve(out,id+'.jpg'),type:'jpeg',quality:86});assert.ok(shot.byteLength>10000);
 }
 assert.ok(await page.evaluate(()=>window.palaceCa02Review.setView('pattern-practice')),'AX05 practice view unsupported');
 const hud=page.locator('#palace-pattern-review-hud');await hud.waitFor({state:'visible'});
 await page.locator('canvas').click({position:{x:640,y:360}});
 await page.keyboard.press('e');
 let initial=await page.evaluate(()=>window.palaceCa02Review.inspect());assert.equal(initial.pattern.status,'active',`E starts the local pattern exercise: ${JSON.stringify(initial)} errors=${JSON.stringify(report.errors)}`);
 await page.keyboard.press('e');
 let state=(await page.evaluate(()=>window.palaceCa02Review.inspect())).pattern;
 assert.equal(state.slot,0,'wrong first motif is rejected and resets the sequence');assert.match(state.message,/纹样不合/);
 await page.keyboard.press('e');await page.keyboard.press('d');await page.keyboard.press('e');
 await page.keyboard.press('d');await page.keyboard.press('e');await page.keyboard.press('d');await page.keyboard.press('e');
 state=(await page.evaluate(()=>window.palaceCa02Review.inspect())).pattern;
 assert.equal(state.status,'success','keyboard A/D/E completes the three physical pattern slots');
 assert.match(await hud.innerText(),/复位完成/);
 await page.screenshot({path:resolve(out,'ax05-pattern-complete.jpg'),type:'jpeg',quality:88});
 await page.keyboard.press('r');assert.equal((await page.evaluate(()=>window.palaceCa02Review.inspect())).pattern.status,'idle','R makes the practice repeatable');
 await page.keyboard.press('e');await page.keyboard.press('Escape');
 assert.match((await page.evaluate(()=>window.palaceCa02Review.inspect())).pattern.message,/已取消/);
 assert.ok(await page.evaluate(()=>window.palaceCa02Review.setView('pattern-off-axis')),'off-axis validation view unsupported');
 await page.keyboard.press('e');state=(await page.evaluate(()=>window.palaceCa02Review.inspect())).pattern;
 assert.equal(state.status,'idle','the practice rejects an off-axis start');
 report.patternPractice={wrongMotifRejected:true,sequence:'double-ridge/whorl/crack',repeat:true,cancel:true,offAxisRejected:true,status:state.message};
 assert.deepEqual(report.errors,[]);report.passed=true;
}finally{await browser?.close().catch(()=>{});await server.close();await rm(cache,{recursive:true,force:true});await writeFile(resolve(out,'review.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify(report,null,2));
