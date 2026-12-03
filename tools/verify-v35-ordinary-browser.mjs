import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm,writeFile,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';

// Ordinary new guest, no seed, camera probe, position override or fixture.
// Use only a fresh isolated browser; never attach to the desktop browser.
const root=fileURLToPath(new URL('../',import.meta.url));
const release=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const web=join(root,'tools','voxel-tavern','dist');
await stat(join(web,'town-blockout.html'));
const out=resolve(process.argv[2]??join(root,'.evidence','v35-ordinary-entry-'+release.slice(0,8)));
await mkdir(out,{recursive:false});
const temp=await mkdtemp(join(out,'isolated-'));
const ledger=join(temp,'guest');await mkdir(ledger);
const env={...process.env,TOWN_RELEASE:release,PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',
 PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_GUEST_LEDGER_DIR:ledger,
 PRESENCE_LOCAL_WEB_DIR:web,PRESENCE_WAKE_FRONT_ON_START:'on',TEST_FIREWORKS:'off',
 TOWN_NIGHT_BEACON_RECEIPT:join(temp,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(temp,'weather.json')};
for(const k of ['PRESENCE_MOUNTAIN_PORT','PRESENCE_WEST_PORT','PRESENCE_SUMMIT_PORT','PRESENCE_SKY_PORT','PRESENCE_MINE_PORT','PRESENCE_MINE2_PORT','PRESENCE_SUMMIT_PASSPORT','OWNER_KEY'])delete env[k];
let child,browser,serverLog='';
const result={release,entry:'/town-blockout.html',seeded:false,arms:[]};
try{
 child=spawn(process.execPath,['--import','tsx','tools/start-d-j01-mounted-local.ts'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
 for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{serverLog=(serverLog+b.toString()).slice(-30000);});
 const deadline=Date.now()+210000;let m;
 while(!(m=serverLog.match(/Local mounted town entry: (http:\/\/127\.0\.0\.1:\d+\/)/))){
  assert.equal(child.exitCode,null,serverLog.slice(-4000));
  if(Date.now()>deadline)throw Error('Server startup timeout: '+serverLog.slice(-4000));
  await delay(200);
 }
 const chrome=process.env.CHROMIUM_PATH??['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath:chrome,args:['--use-gl=angle','--use-angle=d3d11']});
 const configurations=[{name:'desktop',viewport:{width:1280,height:720},deviceScaleFactor:1}];
 if(process.argv.includes('--mobile'))configurations.push({name:'mobile-emulated',viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'});
 for(const {name,...config} of configurations){
  const arm={name,errors:[],join:null,front:null,corrections:[],feet:[]};result.arms.push(arm);
  const ctx=await browser.newContext({...config,locale:'zh-CN'});
  try{
   await ctx.addInitScript(()=>{
    Object.defineProperty(Element.prototype,'requestPointerLock',{value:undefined});
    window.__entryFrames=0;
    window.__motionFrames=[];
    document.addEventListener('town-frame-profile',e=>{window.__entryFrames++;window.__entryFrame=e.detail;window.__motionFrames.push({time:performance.now(),y:e.detail.cameraY,foot:e.detail.ridge?.foot,position:document.querySelector('#position')?.textContent});if(window.__motionFrames.length>3000)window.__motionFrames.shift();},true);
   });
   const page=await ctx.newPage();
   page.on('pageerror',e=>arm.errors.push('PAGE '+e.message));
   page.on('console',msg=>{if(msg.type()==='error')arm.errors.push('CONSOLE '+msg.text()+' '+msg.location().url);});
   page.on('response',r=>{if(r.status()>=400)arm.errors.push('HTTP '+r.status()+' '+new URL(r.url()).pathname);});
   page.on('websocket',ws=>{if(new URL(ws.url()).pathname.startsWith('/presence'))ws.on('framereceived',({payload})=>{
    if(typeof payload!=='string')return;
    try{const message=JSON.parse(payload);if(message.type==='join'&&message.self)arm.join={persistent:message.persistentGuest,domain:message.worldDomain,revision:message.worldRevision};if(message.type==='cable-line'&&message.line===1)arm.front=message.stage;if(message.type==='world-domain-motion-correction')arm.corrections.push(message);if(message.type==='world-domain-foot')arm.feet.push(message.foot);}catch{}
   });});
   const start=Date.now();
   await page.goto(new URL('town-blockout.html?profile',m[1]).href,{waitUntil:'domcontentloaded',timeout:120000});
   await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden||!document.querySelector('#town-entry-continue')?.hidden||!document.querySelector('#town-entry-error')?.hidden,null,{timeout:120000});
   assert.ok(await page.locator('#town-entry-error').evaluate(e=>e.hidden),'entry error');
   if(await page.locator('#town-entry-continue').isVisible())await page.locator('#town-entry-continue').click();
   await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden&&window.__entryFrames>=10,null,{timeout:120000});
   for(let i=0;i<200&&(!arm.join||!arm.front);i++)await delay(100);
   assert.deepEqual(arm.join,{persistent:true,domain:'town',revision:0});
   assert.equal(arm.front,'one-station');
   arm.entryMs=Date.now()-start;
   arm.version=await page.locator('#town-release-status').textContent();
   assert.match(arm.version,/版本一致/);
   arm.render=await page.evaluate(()=>{
    const gl=document.querySelector('#scene canvas').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight],frames:window.__entryFrames,draws:window.__entryFrame?.calls,triangles:window.__entryFrame?.triangles,position:document.querySelector('#position')?.textContent};
   });
   if(process.argv.includes('--motion')){
    const raf=n=>page.evaluate(n=>new Promise(done=>{let i=0;function tick(){if(++i>=n)done();else requestAnimationFrame(tick);}requestAnimationFrame(tick);}),n);
    await raf(60);
    const mobile=name==='mobile-emulated';
    const jump=async()=>{
     if(mobile){assert.ok(await page.locator('#touch-jump').isVisible());assert.ok(await page.locator('#touch-jump').isEnabled());await page.locator('#touch-jump').tap();}
     else {await page.locator('#scene canvas').focus();await page.keyboard.press('Space');}
    };
    const coord=async()=>{const s=await page.locator('#position').textContent();const m=s.match(/东\s*(-?[\d.]+)\s*m\s*·\s*北\s*(-?[\d.]+)\s*m/);assert.ok(m,s);return [+m[1],+m[2]];};
    const exerciseJump=async(label)=>{
     await page.waitForFunction(()=>!document.querySelector('#touch-jump').disabled,{timeout:30000});
     const base=await page.evaluate(()=>({y:window.__entryFrame.cameraY,t:performance.now()}));
     const count=arm.corrections.length;
     await jump();await raf(65);
     const rows=await page.evaluate(t=>window.__motionFrames.filter(f=>f.time>=t),base.t);
     const dy=rows.map(r=>r.y-base.y).filter(Number.isFinite);
     const info={label,base:base.y,peak:Math.max(...dy),final:dy.at(-1),airFrames:rows.filter(r=>r.position?.includes('腾空')).length,corrections:arm.corrections.length-count};
     (arm.jumps??=[]).push(info);
     assert.ok(info.peak>1.05&&info.peak<1.5,JSON.stringify(info));assert.ok(info.airFrames>=15,JSON.stringify(info));assert.ok(Math.abs(info.final)<.12,JSON.stringify(info));assert.equal(info.corrections,0,JSON.stringify(info));
    };
    await exerciseJump('stationary');
    const before=await coord(),count=arm.corrections.length;
    if(mobile){
     const pad=await page.locator('#touch-walk').boundingBox();assert.ok(pad);
     const cdp=await ctx.newCDPSession(page);const x=pad.x+pad.width/2,y=pad.y+pad.height/2;
     try{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-42}]});await raf(70);}
     finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
    }else{await page.keyboard.down('w');try{await raf(70);}finally{await page.keyboard.up('w');}}
    await raf(45);const after=await coord();const displacement=Math.hypot(after[0]-before[0],after[1]-before[1]);
    arm.walk={before,after,displacement,corrections:arm.corrections.length-count};
    assert.ok(displacement>3,JSON.stringify(arm.walk));assert.equal(arm.walk.corrections,0,JSON.stringify(arm.walk));
    await exerciseJump('after walking');
    assert.equal(arm.corrections.length,0);
   }
   await page.screenshot({path:join(out,name+'.png')});
   assert.ok(arm.render.draws>0&&arm.render.triangles>0);
   assert.deepEqual(arm.errors,[]);
   arm.status='PASS';
  }finally{await ctx.close();}
 }
 result.status='PASS';console.log(JSON.stringify(result,null,2));
}finally{
 if(browser)await browser.close();
 if(child&&child.exitCode===null){const done=once(child,'exit');child.kill();await Promise.race([done,delay(4000)]);}
 await writeFile(join(out,'entry.json'),JSON.stringify(result,null,2));
 await writeFile(join(out,'server.log'),serverLog);
 await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});
}
