import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('../',import.meta.url)),sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const out=resolve(root,'.evidence/goal-a-alien-art-'+sha.slice(0,8)+(process.argv[2]?'-'+process.argv[2]:''));await mkdir(out,{recursive:true});
const html='<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><script type="module" src="/tools/fixtures/goal-a-alien-art-review.ts"></script>';
const server=await createServer({configFile:false,root,cacheDir:resolve(out,'.vite-cache'),resolve:{dedupe:['three']},optimizeDeps:{noDiscovery:true,include:['three']},plugins:[{name:'goal-a-art-review',configureServer(vite){vite.middlewares.use('/goal-a-art-review',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(html)})}}],server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;const result={sha,scope:'actual mounted domain host; supported review camera viewpoints only; not continuous normal input or production authority',views:{},errors:[],passed:false};
try{
 await server.listen();
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-gl=angle','--use-angle=d3d11']});
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 page.on('pageerror',e=>result.errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/goal-a-art-review',{waitUntil:'domcontentloaded',timeout:24000});
 await page.waitForFunction(()=>typeof window.goalAArtReview==='function',undefined,{timeout:12000});
 console.log('Goal-A art review module ready');
 for(const name of process.argv[3]==='relay'?['relayConsole']:process.argv[3]==='equipment'?['landingComms','quarryTerminal','quarryBench']:['landingOutside','landingInside','quarryOutside','quarryPlant','relayOutside','relayConsole','observatoryOutside','observatoryChart']){
  console.log('Goal-A supported camera '+name);
  result.views[name]=await page.evaluate(n=>window.goalAArtReview(n),name);
  await page.screenshot({path:resolve(out,name+'.jpg'),type:'jpeg',quality:85});
 }
 assert.deepEqual(result.errors,[]);result.passed=true;
}finally{await writeFile(resolve(out,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));await browser?.close();await server.close()}
