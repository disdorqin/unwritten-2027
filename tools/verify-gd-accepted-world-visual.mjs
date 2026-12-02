import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createReadStream,existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm,stat,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {chromium} from '@playwright/test';
import {createPresenceServer} from '../src/presence/server.ts';
import {createAnonymousGuestLedger} from '../src/presence/anonymous-guest-ledger.ts';
import {defaultPresenceWorldDomains} from '../src/presence/world-domain-registry.ts';
import {createGoalBExpeditionService} from './voxel-tavern/town-blockout/goal-b-expedition-service.ts';
import {createMountedPresenceSky} from './voxel-tavern/town-blockout/mounted-presence-sky.ts';
import {getGoalBExpeditionManifest,goalBAnchorSamplingPoint} from './voxel-tavern/town-blockout/goal-b-expedition-manifest.ts';
const root=fileURLToPath(new URL('../',import.meta.url)),viewer=join(root,'tools','voxel-tavern');
const out=resolve(process.argv[2]??'.evidence/gd-accepted-world-visual'),web=resolve(process.argv[3]??join(out,'dist'));
const domain=process.argv[4]??'sky',mobile=process.argv.includes('--mobile'),walk=process.argv.includes('--walk');
const temp=await mkdtemp(join(tmpdir(),'gd-visual-guest-'));
await mkdir(out,{recursive:true});
const report={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),scope:'ordinary built town viewer, isolated accepted-domain fixture; no production story grant, desktop headless WebGL2',domain,mobile,errors:[],status:'failed'};
const sky=createMountedPresenceSky();
const service=createGoalBExpeditionService({sky,resolveCableRideRequest:()=>({kind:'rejected',reason:'locked'}),resolveCableRidePose:()=>undefined,
 mountedGuestMotion:{initialFoot:{east:0,north:0,height:0,yaw:0},supportsStep:(d,f,t)=>d==='sky'&&sky.supportsStep(f,t)},dispose:()=>sky.dispose()});
let server,browser,ledger;
const media={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.glb':'model/gltf-binary','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav'};
function serve(req,res){
 const name=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
 if(name==='/healthz'){res.writeHead(200,{'content-type':'text/plain','cache-control':'no-store'}).end('town-preview '+report.source+'\n');return;}
 const base=/^\/(?:models|images)\//.test(name)?join(root,'public'):web;
 const path=resolve(base,name==='/'?'town-blockout.html':name.slice(1));
 if(!path.startsWith(base+sep)){res.writeHead(404).end();return;}
 stat(path).then(s=>{if(!s.isFile()){res.writeHead(404).end();return;}res.writeHead(200,{'content-type':media[extname(path)]??'application/octet-stream','content-length':s.size});createReadStream(path).on('error',()=>res.destroy()).pipe(res);}).catch(()=>{res.writeHead(name==='/favicon.ico'?204:404).end();});
}
try{
 if(!existsSync(join(web,'town-blockout.html'))){
  const req=createRequire(join(viewer,'package.json')),vite=join(dirname(req.resolve('vite/package.json')),'bin','vite.js');
  execFileSync(process.execPath,[vite,'build','--mode','town-preview','--outDir',web],{cwd:viewer,stdio:'inherit',windowsHide:true});
 }
 let foot;
 if(domain==='sky')foot=sky.landingFoot({east:-14,north:-35,height:750});
 else {
  assert.ok(await service.prepareAcceptedDomains([domain]));
  if(domain==='weiyang-hub')foot=service.expedition.dockingApproach();
  else {
   const m=getGoalBExpeditionManifest(domain);assert.ok(m);
   const p=service.expedition.resolvePlanetAnchor(domain,goalBAnchorSamplingPoint(m,m.entry));assert.ok(p);
   foot={east:p.east+m.origin.east,north:p.north+m.origin.north,height:p.height};
  }
 }
 assert.ok(foot);
 ledger=createAnonymousGuestLedger(temp,{secureCookie:false});
 server=await createPresenceServer({host:'127.0.0.1',port:0,requestListener:serve,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',
  worldDomainEndpoints:[{path:'/presence-test-visual',domainId:'sky'}],anonymousGuest:ledger,mountedGuestMotion:service.policy.mountedGuestMotion,connectionLog(){}});
 const base='http://127.0.0.1:'+server.address().port;
 const issue=await fetch(base+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(issue.status,204);
 const cookie=issue.headers.get('set-cookie').split(';')[0],owner={},binding=ledger.bind({headers:{cookie}},owner);
 assert.ok(binding&&ledger.commit(binding.principal,owner,binding.checkpoint,{domain,revision:1,foot:{...foot,yaw:domain==='weiyang-hub'?Math.PI:0}}));
 ledger.release(binding.principal,owner);
 const executablePath=process.env.CHROMIUM_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath,args:['--use-gl=angle','--use-angle=d3d11']});
 const context=await browser.newContext({viewport:mobile?{width:430,height:932}:{width:1280,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile});
 await context.addCookies([{name:cookie.split('=')[0],value:cookie.slice(cookie.indexOf('=')+1),domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Strict'}]);
 await context.addInitScript(()=>{
  HTMLCanvasElement.prototype.requestPointerLock=undefined;
  window.gdFrames=[];window.gdGPU=null;
  const get=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(...args){const gl=get.apply(this,args);if(gl&&args[0]==='webgl2'&&!window.gdGPU){const ext=gl.getExtension('WEBGL_debug_renderer_info');window.gdGPU={renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),version:gl.getParameter(gl.VERSION)};}return gl;};
  document.addEventListener('town-frame-profile',e=>{if(e.detail.ready&&e.detail.domain){window.gdFrames.push(e.detail);if(window.gdFrames.length>400)window.gdFrames.shift();}},true);
 });
 const page=await context.newPage();let joined,poses=0,acceptedFoot;
 page.on('pageerror',e=>report.errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))report.errors.push(r.status()+' '+r.url());});
 page.on('websocket',ws=>{ws.on('framereceived',({payload})=>{if(typeof payload!=='string')return;try{const m=JSON.parse(payload);if(m.type==='join'&&m.self)joined={domain:m.worldDomain,revision:m.worldRevision,persistent:m.persistentGuest};if(m.type==='world-domain-foot'&&m.domain===domain)acceptedFoot=m.foot;}catch{}});ws.on('framesent',({payload})=>{if(Buffer.isBuffer(payload)&&payload.length===12)poses++;});});
 await page.goto(base+'/?profile',{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden===true||document.querySelector('#town-entry-continue')?.hidden===false||document.querySelector('#town-entry-error')?.hidden===false,undefined,{timeout:60000});
 assert.equal(await page.locator('#town-entry-error').isVisible(),false);
 if(await page.locator('#town-entry-continue').isVisible())await page.locator('#town-entry-continue').click();
 await page.locator('#scene canvas').waitFor({state:'visible',timeout:30000});
 await page.locator('#scene canvas').click({position:{x:180,y:160}});
 await page.waitForFunction(d=>window.gdFrames.some(f=>f.domain===d&&f.ready&&f.calls>0),domain,{timeout:45000});
 assert.deepEqual(joined,{domain,revision:1,persistent:true});
 await page.evaluate(()=>{window.gdFrames=[];});
 if(walk){
  const before=await page.evaluate(()=>window.gdFrames.at(-1)?.actualFoot??null);
  await page.waitForFunction(()=>window.gdFrames.length>2);
  const start=before??await page.evaluate(()=>window.gdFrames.at(-1).actualFoot);
  try{
   await page.keyboard.down('w');
   await page.waitForFunction(start=>{const f=window.gdFrames.at(-1)?.actualFoot;return f&&Math.hypot(f.east-start.east,f.north-start.north)>3;},start,{timeout:10000});
  }finally{await page.keyboard.up('w');}
  await page.waitForTimeout(1200);
  const end=await page.evaluate(()=>window.gdFrames.at(-1).actualFoot);
  assert.ok(acceptedFoot,'real Presence accepted foot');
  assert.ok(Math.hypot(acceptedFoot.east-start.east,acceptedFoot.north-start.north)>2.5,'server accepted actual movement');
  assert.ok(Math.hypot(acceptedFoot.east-end.east,acceptedFoot.north-end.north,acceptedFoot.height-end.height)<.75,'camera/accepted feet agree');
  report.walk={start,end,accepted:acceptedFoot,metres:Math.hypot(end.east-start.east,end.north-start.north)};
 }else await page.waitForTimeout(3000);
 const snapshot=await page.evaluate(()=>({gpu:window.gdGPU,frames:window.gdFrames,position:document.getElementById('position')?.textContent}));
 const frames=snapshot.frames.filter(f=>f.domain===domain&&f.ready&&f.frameMs>0&&f.frameMs<1000);
 assert.ok(frames.length>=3,'actual frames in accepted scene');
 const times=frames.map(f=>f.frameMs).sort((a,b)=>a-b);
 report.joined=joined;report.poses=poses;report.gpu=snapshot.gpu;report.frames=frames.length;
 report.fps=1000/(times.reduce((a,b)=>a+b,0)/times.length);report.p95Ms=times[Math.floor(times.length*.95)];
 report.calls=frames.at(-1).calls;report.triangles=frames.at(-1).triangles;report.foot=frames.at(-1).actualFoot;report.position=snapshot.position;
 await page.screenshot({path:join(out,domain+(mobile?'-mobile':'-desktop')+(walk?'-walk':'')+'.png')});
 assert.ok(report.gpu?.version?.includes('WebGL 2'));assert.deepEqual(report.errors,[]);report.status='passed';
}catch(e){report.failure=String(e);process.exitCode=1;}
finally{await browser?.close();await server?.close();if(!server)ledger?.close();service.policy.dispose();await writeFile(join(out,domain+(mobile?'-mobile':'-desktop')+(walk?'-walk':'')+'.json'),JSON.stringify(report,null,2));await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});console.log(JSON.stringify(report));}
