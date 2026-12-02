import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm,writeFile,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';

const current=fileURLToPath(new URL('../',import.meta.url));
const old=resolve(process.argv[2]??'');
assert.ok(process.argv[2]&&process.argv[3],'usage: node tools/verify-v35-release-turn-compare.mjs OLD_WORKTREE FRESH_EVIDENCE_DIR');
const out=resolve(process.argv[3]);await mkdir(out);
const sha=root=>execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const oldSha=sha(old),newSha=sha(current);
assert.equal(oldSha,'1bacbf370f57d587aee615db818e9b631eceb6a9');
const result={oldSha,newSha,viewport:[1280,720],dpr:1,quality:'smooth',scope:'ordinary new guests, actual input drag at birth plaza; render-only common rim camera separately, not player traversal; old legacy town authority versus new mounted authority',arms:[]};
const chrome=process.env.CHROMIUM_PATH??['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
assert.ok(chrome,'system Chrome required');
const legacyBoot = [
"import {startPresence} from './src/presence/start.ts';",
"import {createReadStream} from 'node:fs';import {stat,realpath} from 'node:fs/promises';import {resolve,sep,extname} from 'node:path';",
"const web=await realpath('tools/voxel-tavern/dist'),pub=await realpath('public');",
"const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary','.svg':'image/svg+xml','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg'};",
"await startPresence((req,res)=>{let p;try{p=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname)}catch{res.writeHead(400).end();return}if(p==='/healthz'){res.end('town-preview '+process.env.TOWN_RELEASE);return;}if(p==='/favicon.ico'){res.writeHead(204).end();return;}const base=p.startsWith('/models/')?pub:web;const file=resolve(base,p==='/'?'town-blockout.html':'.'+p);if(!file.startsWith(base+sep)){res.writeHead(404).end();return;}void realpath(file).then(async f=>{if(!f.startsWith(base+sep))throw Error('outside mount');const s=await stat(f);if(!s.isFile())throw Error('not file');res.writeHead(200,{'content-type':mime[extname(f)]??'application/octet-stream','content-length':s.size});if(req.method==='HEAD')res.end();else createReadStream(f).on('error',()=>res.destroy()).pipe(res);}).catch(()=>{if(!res.headersSent)res.writeHead(404).end();else res.destroy();});});"
].join('\n');
const stats=values=>{const x=values.filter(Number.isFinite).sort((a,b)=>a-b);const q=p=>x[Math.max(0,Math.ceil(p*x.length)-1)];return x.length?{n:x.length,p50:q(.5),p95:q(.95),p99:q(.99),max:x.at(-1),mean:x.reduce((a,b)=>a+b,0)/x.length}:null;};
const order=(process.env.V35_COMPARE_ORDER??'old,new,new,old').split(',');
try{
 for(const [idx,kind] of order.entries()){
  assert.ok(['old','new'].includes(kind));
  const root=kind==='old'?old:current,release=sha(root),web=join(root,'tools','voxel-tavern','dist');
  await stat(join(web,'town-blockout.html'));
  const tmp=await mkdtemp(join(out,'isolated-')),ledger=join(tmp,'guest');await mkdir(ledger);
  const env={...process.env,TOWN_RELEASE:release,PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_LOCAL_WEB_DIR:web,PRESENCE_GUEST_LEDGER_DIR:ledger,TEST_FIREWORKS:'off',TOWN_NIGHT_BEACON_RECEIPT:join(tmp,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(tmp,'weather.json'),TOWN_NIGHT_SCHEDULE:JSON.stringify({dawnEpoch:Date.now()-1000,beaconOffsetsAfterDusk:Array.from({length:12},(_,d)=>50000+d*11000),cueFreshnessMs:60000})};
  for(const k of ['PRESENCE_MOUNTAIN_PORT','PRESENCE_WEST_PORT','PRESENCE_SUMMIT_PORT','PRESENCE_SKY_PORT','PRESENCE_MINE_PORT','PRESENCE_MINE2_PORT','PRESENCE_SUMMIT_PASSPORT','OWNER_KEY','PRESENCE_UNIFIED_DOMAINS','PRESENCE_PERSISTENT_GUESTS','PRESENCE_WAKE_FRONT_ON_START'])delete env[k];
  if(kind==='new')Object.assign(env,{PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_WAKE_FRONT_ON_START:'on'});
  const arm={kind,release,errors:[],phases:{},join:null};result.arms.push(arm);
  let child,browser,log='';
  try{
   child=spawn(process.execPath,kind==='old'?['--import','tsx','--input-type=module','-e',legacyBoot]:['--import','tsx','tools/start-d-j01-mounted-local.ts'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
   for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{log=(log+b.toString()).slice(-20000);});
   let m;const deadline=Date.now()+90000;
   while(!(m=log.match(/Town presence listening on (\d+)/))){assert.equal(child.exitCode,null,log);if(Date.now()>deadline)throw Error('server startup timeout '+log);await delay(150);}
   const origin='http://127.0.0.1:'+m[1];
   browser=await chromium.launch({headless:true,executablePath:chrome,args:['--use-gl=angle','--use-angle=d3d11','--disable-gpu-shader-disk-cache','--disable-gpu-program-cache']});
   const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1,locale:'zh-CN'});
   await ctx.addInitScript(()=>{
    Object.defineProperty(Element.prototype,'requestPointerLock',{value:undefined});
    localStorage.setItem('unwritten.quality.tier.v1','smooth');
    const cap=window.__compare={rows:[],render:null,compiles:0,bytes:0,pointerMoves:0,locked:false};
    const proto=WebGL2RenderingContext.prototype,compile=proto.compileShader,buffer=proto.bufferData;
    proto.compileShader=function(...args){cap.compiles++;return compile.apply(this,args);};
    proto.bufferData=function(...args){const a=args[1];cap.bytes+=typeof a==='number'?a:(a?.byteLength??0);return buffer.apply(this,args);};
    document.addEventListener('town-frame-profile',e=>{cap.render={draws:e.detail.calls,tris:e.detail.triangles,frameMs:e.detail.frameMs,heading:e.detail.ridge?.heading};},true);
    document.addEventListener('pointermove',e=>{if(e.buttons&1)cap.pointerMoves++;},true);
    document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)cap.locked=true;});
    let last;function loop(t){if(last!==undefined)cap.rows.push({gap:t-last,render:cap.render,compiles:cap.compiles,bytes:cap.bytes});last=t;requestAnimationFrame(loop);}requestAnimationFrame(loop);
   });
   const page=await ctx.newPage();
   page.on('pageerror',e=>arm.errors.push('PAGE '+e.message));
   page.on('console',m=>{if(m.type()==='error')arm.errors.push('CONSOLE '+m.text()+' '+m.location().url);});
   page.on('response',r=>{if(r.status()>=400)arm.errors.push('HTTP '+r.status()+' '+new URL(r.url()).pathname);});
   page.on('websocket',ws=>{ws.on('framereceived',({payload})=>{if(typeof payload==='string')try{const m=JSON.parse(payload);if(m.type==='join'&&m.self)arm.join={persistent:m.persistentGuest===true,domain:m.worldDomain??'legacy-town'};}catch{}});});
   const start=Date.now();
   await page.goto(origin+'/town-blockout.html?profile&pPerfMeasure',{waitUntil:'domcontentloaded',timeout:120000});
   await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden||!document.querySelector('#town-entry-continue')?.hidden||!document.querySelector('#town-entry-error')?.hidden,null,{timeout:120000});
   assert.ok(await page.locator('#town-entry-error').evaluate(e=>e.hidden));
   if(await page.locator('#town-entry-continue').isVisible())await page.locator('#town-entry-continue').click();
   await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden&&window.__compare.render?.draws>0,null,{timeout:120000});
   for(let i=0;i<100&&!arm.join;i++)await delay(100);
   assert.ok(arm.join,'real town join required');if(kind==='new')assert.equal(arm.join.persistent,true);
   arm.entryMs=Date.now()-start;
   arm.gpu=await page.evaluate(()=>{const gl=document.querySelector('#scene canvas').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight]};});
   assert.match(arm.gpu.renderer,/RTX 4060/i);
   arm.position=await page.locator('#position').textContent();
   assert.match(arm.position,/东\s*223(?:\.0)?\s*m\s*·\s*北\s*180(?:\.0)?\s*m/);
   const raf=async n=>page.evaluate(n=>new Promise(done=>{let i=0;function f(){if(++i>=n)done();else requestAnimationFrame(f);}requestAnimationFrame(f);}),n);
   const mark=()=>page.evaluate(()=>{const c=window.__compare;return {index:c.rows.length,compiles:c.compiles,bytes:c.bytes,heading:c.render?.heading};});
   const phase=async(name,action)=>{
    const a=await mark();await action();const b=await mark();
    const rows=await page.evaluate(([s,e])=>window.__compare.rows.slice(s,e),[a.index,b.index]);
    arm.phases[name]={gap:stats(rows.map(r=>r.gap)),draws:stats(rows.map(r=>r.render?.draws)),triangles:stats(rows.map(r=>r.render?.tris)),compiles:b.compiles-a.compiles,uploadBytes:b.bytes-a.bytes,headings:[a.heading,b.heading],raw:rows};
   };
   await phase('plazaStill',()=>raf(24));
   const drag=async()=>{for(let group=0;group<4;group++){await page.mouse.move(360,380);await page.mouse.down();try{for(let step=1;step<=6;step++){await page.mouse.move(360+step*(2*Math.PI/.003/24),380);await raf(4);}}finally{await page.mouse.up();}}};
   await phase('plazaFirstTurn',drag);await phase('plazaRepeatTurn',drag);
   arm.input=await page.evaluate(()=>({pointerMoves:window.__compare.pointerMoves,locked:window.__compare.locked,position:document.querySelector('#position').textContent}));
   assert.ok(arm.input.pointerMoves>=48&&!arm.input.locked);
   assert.match(arm.input.position,/东\s*223(?:\.0)?\s*m\s*·\s*北\s*180(?:\.0)?\s*m/);
   await page.screenshot({path:join(out,kind+'-'+idx+'-plaza.png')});
   // Common render-only rim camera: same coordinates, no guest movement.
   const turn=async i=>page.evaluate(i=>{const a=i*2*Math.PI/24,position=[2,12.505027198791504,-159];document.dispatchEvent(new CustomEvent('town-p1-perf-control',{detail:{enabled:true,camera:{position,target:[2+Math.sin(a)*50,position[1]-5,-159+Math.cos(a)*50]}}}));},i);
   await turn(0);await phase('rimStill',()=>raf(24));
   const rim=async()=>{for(let i=1;i<=24;i++){await turn(i);await raf(4);}};
   await phase('rimFirstTurn',rim);await phase('rimRepeatTurn',rim);
   await page.screenshot({path:join(out,kind+'-'+idx+'-rim.png')});
   await page.evaluate(()=>document.dispatchEvent(new CustomEvent('town-p1-perf-control',{detail:{enabled:true}})));
   arm.status=arm.errors.length?'ERRORS':'PASS';
  }catch(e){arm.failure=String(e.stack??e);throw e;}
  finally{
   if(browser)await browser.close();
   if(child&&child.exitCode===null){const done=once(child,'exit');child.kill();await Promise.race([done,delay(4000)]);if(child.exitCode===null)child.kill('SIGKILL');}
   await writeFile(join(out,kind+'-'+idx+'-server.log'),log);
   await rm(tmp,{recursive:true,force:true,maxRetries:3,retryDelay:200});
   await writeFile(join(out,'comparison.json'),JSON.stringify(result,null,2));
   console.log(JSON.stringify({...arm,phases:Object.fromEntries(Object.entries(arm.phases).map(([k,{raw,...v}])=>[k,v]))}));
  }
 }
}finally{await writeFile(join(out,'comparison.json'),JSON.stringify(result,null,2));}
