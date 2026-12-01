import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createReadStream,existsSync} from 'node:fs';
import {mkdir,mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import {startPresence} from '../src/presence/start.ts';
const root=fileURLToPath(new URL('../',import.meta.url)),viewer=join(root,'tools','voxel-tavern');
const out=resolve(process.argv[2]??'.evidence/d-j01-guest-entry');
assert.ok(!existsSync(out),'Use fresh evidence directory');
await mkdir(out,{recursive:true});
const temp=await mkdtemp(join(root,'.d-j01-guest-')),web=join(temp,'web'),ledger=join(temp,'guest');
await mkdir(ledger);
const req=createRequire(join(viewer,'package.json')),vite=join(dirname(req.resolve('vite/package.json')),'bin','vite.js');
const report={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),scope:'ordinary root entry, anonymous cookie, same principal across fresh page; no cross-domain grant',status:'failed',sessions:[],errors:[]};
let server,browser;
const media={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.glb':'model/gltf-binary','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
function serve(incoming,outgoing){
 const path=decodeURIComponent(new URL(incoming.url,'http://127.0.0.1').pathname);
 const base=path.startsWith('/models/')?join(root,'public'):web;
 const file=resolve(base,path==='/'?'town-blockout.html':path.slice(1));
 if(!file.startsWith(base+sep)){outgoing.writeHead(404).end();return;}
 stat(file).then(info=>{if(!info.isFile()){outgoing.writeHead(404).end();return;}outgoing.writeHead(200,{'content-type':media[extname(file)]??'application/octet-stream','content-length':info.size});createReadStream(file).on('error',()=>outgoing.destroy()).pipe(outgoing);}).catch(()=>{if(path==='/favicon.ico')outgoing.writeHead(204).end();else outgoing.writeHead(404).end();});
}
async function wait(check,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(check())return;await new Promise(r=>setTimeout(r,100));}throw Error('Condition timeout');}
async function getPrincipal(){const files=(await readdir(ledger)).filter(f=>/^[a-f0-9]{64}\.json$/.test(f));assert.equal(files.length,1);return JSON.parse(await readFile(join(ledger,files[0]),'utf8')).principal;}
try{
 execFileSync(process.execPath,[vite,'build','--mode','town-preview','--outDir',web],{cwd:viewer,stdio:'inherit',windowsHide:true});
 for(const key of ['PRESENCE_MOUNTAIN_PORT','PRESENCE_WEST_PORT','PRESENCE_SUMMIT_PORT','PRESENCE_SKY_PORT','PRESENCE_MINE_PORT','PRESENCE_MINE2_PORT','PRESENCE_SUMMIT_PASSPORT'])delete process.env[key];
 Object.assign(process.env,{PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_GUEST_LEDGER_DIR:ledger,TOWN_NIGHT_BEACON_RECEIPT:join(temp,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(temp,'weather.json')});
 server=await startPresence(serve);
 const base='http://127.0.0.1:'+server.address().port;
 const executablePath=process.env.CHROMIUM_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
 browser=await chromium.launch({headless:true,executablePath,args:['--use-gl=angle','--use-angle=d3d11']});
 const context=await browser.newContext({viewport:{width:960,height:640}});
 await context.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=undefined;});
 let first;
 for(let i=0;i<2;i++){
  const page=await context.newPage();let joined,poses=0;
  page.on('pageerror',e=>report.errors.push(String(e)));
  page.on('websocket',ws=>{ws.on('framereceived',({payload})=>{if(typeof payload!=='string')return;try{const m=JSON.parse(payload);if(m.type==='join'&&m.self)joined={persistentGuest:m.persistentGuest,domain:m.worldDomain,revision:m.worldRevision};}catch{}});ws.on('framesent',({payload})=>{if(Buffer.isBuffer(payload)&&payload.length===12)poses++;});});
  await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>document.querySelector('#town-entry')?.hidden===true||document.querySelector('#town-entry-continue')?.hidden===false||document.querySelector('#town-entry-error')?.hidden===false,undefined,{timeout:90000});
  assert.equal(await page.locator('#town-entry-error').isVisible(),false);
  if(await page.locator('#town-entry-continue').isVisible())await page.locator('#town-entry-continue').click();
  await page.locator('#scene canvas').waitFor({state:'visible',timeout:90000});
  await page.locator('#scene canvas').click({position:{x:320,y:250}});
  await wait(()=>joined?.persistentGuest===true&&poses>0,30000);
  assert.deepEqual(joined,{persistentGuest:true,domain:'town',revision:0});
  const cookie=(await context.cookies()).find(c=>c.name==='unwritten_guest_v1');
  assert.ok(cookie?.httpOnly&&cookie.sameSite==='Strict');
  const principal=await getPrincipal();if(i===0)first=principal;else assert.equal(principal,first);
  report.sessions.push({...joined,poses,online:server.stats().online,stablePrincipal:i===1,httpOnly:cookie.httpOnly,sameSite:cookie.sameSite});
  await page.screenshot({path:join(out,'guest-entry-'+(i+1)+'.png')});
  await page.close();await wait(()=>server.stats().online===0);
 }
 assert.equal(report.errors.length,0);report.status='passed';
}catch(e){report.failure=String(e);process.exitCode=1;}
finally{await browser?.close();await server?.close();await writeFile(join(out,'result.json'),JSON.stringify(report,null,2));await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});console.log(JSON.stringify(report));}
