import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,rm,stat,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocket} from 'ws';
import {setTimeout as delay} from 'node:timers/promises';

// No browser, fixture or production ledger. Start the real mounted entry on
// an isolated ephemeral port after building the ordinary town-preview bundle.
const root=fileURLToPath(new URL('../',import.meta.url));
const web=join(root,'tools','voxel-tavern','dist');
await stat(join(web,'town-blockout.html'));
await mkdir(join(root,'.evidence'),{recursive:true});
const temp=await mkdtemp(join(root,'.evidence','joint-entry-'));
const ledger=join(temp,'guest');
await mkdir(ledger);
const env={...process.env,PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',
 PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_GUEST_LEDGER_DIR:ledger,
 PRESENCE_LOCAL_WEB_DIR:web,TOWN_NIGHT_BEACON_RECEIPT:join(temp,'beacon.json'),
 TOWN_WEATHER_WARNING_RECEIPT:join(temp,'weather.json'),TEST_FIREWORKS:'off'};
for(const key of ['PRESENCE_MOUNTAIN_PORT','PRESENCE_WEST_PORT','PRESENCE_SUMMIT_PORT','PRESENCE_SKY_PORT','PRESENCE_MINE_PORT','PRESENCE_MINE2_PORT','PRESENCE_SUMMIT_PASSPORT','OWNER_KEY'])delete env[key];
const wakeFront=process.argv.includes('--wake-front');
env.PRESENCE_WAKE_FRONT_ON_START=wakeFront?'on':'off';
let child,ws,output='',checks=0;
const deadline=Date.now()+90000;
try{
 child=spawn(process.execPath,['--import','tsx','tools/start-d-j01-mounted-local.ts'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
 for(const pipe of [child.stdout,child.stderr])pipe.on('data',data=>{output=(output+data.toString()).slice(-18000);});
 let match;
 while(!(match=output.match(/Local mounted town entry: http:\/\/127\.0\.0\.1:(\d+)\//))){
  assert.equal(child.exitCode,null,'mounted server exited: '+output.slice(-4000));
  if(Date.now()>deadline)throw Error('Mounted server startup timeout: '+output.slice(-4000));
  await delay(150);
 }
 const origin='http://127.0.0.1:'+match[1];
 const request=async(path,init)=>fetch(origin+path,{signal:AbortSignal.timeout(10000),...init});
 const html=await request('/');assert.equal(html.status,200);assert.match(await html.text(),/\/assets\/townBlockout-/);checks++;
 const glb=await request('/models/goal-world/B/weiyang/modular-space-kit/cables.glb');
 assert.equal(glb.status,200);assert.equal(glb.headers.get('content-type'),'model/gltf-binary');
 assert.equal(Buffer.from(await glb.arrayBuffer()).subarray(0,4).toString(),'glTF');checks++;
 const plant=await request('/models/goal-world/B/garden/quaternius/BushBerries_4.glb.b64');
 assert.equal(plant.status,200);assert.match(plant.headers.get('content-type'),/^text\/plain/);
 assert.equal(Buffer.from((await plant.text()).trim(),'base64').subarray(0,4).toString(),'glTF');checks++;
 const texture=await request('/images/goal-world/B/weiyang/skybox-space/skybox-space-band-2048.png');
 assert.equal(texture.status,200);assert.equal(texture.headers.get('content-type'),'image/png');
 assert.equal(Buffer.from(await texture.arrayBuffer()).subarray(0,8).toString('hex'),'89504e470d0a1a0a');checks++;
 const license=await request('/licenses/goal-world/kenney-modular-space-kit-License.txt',{method:'HEAD'});
 assert.equal(license.status,200);assert.ok(Number(license.headers.get('content-length'))>0);checks++;
 const escape=await request('/models/%2e%2e%2f%2e%2e%2fsrc%2fpresence%2fstart.ts');
 assert.equal(escape.status,404);checks++;
 const guest=await request('/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(guest.status,204);const cookie=guest.headers.get('set-cookie');
 assert.ok(cookie?.includes('HttpOnly')&&cookie.includes('SameSite=Strict'));checks++;
 ws=new WebSocket(origin.replace('http:','ws:')+'/presence',{headers:{cookie:cookie.split(';')[0]}});
 const frames=[];
 const joined=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('ordinary guest join timeout')),10000);
  ws.once('error',e=>{clearTimeout(timer);reject(e);});
  ws.on('message',(data,binary)=>{if(binary)return;const m=JSON.parse(data.toString());frames.push(m);
   if(m.type==='join'&&m.self){clearTimeout(timer);resolve(m);}
  });
 });
 await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'Joint-smoke'}));
 const m=await joined;
 assert.equal(m.persistentGuest,true);assert.equal(m.worldDomain,'town');assert.equal(m.worldRevision,0);checks++;
 if(wakeFront){
  for(let i=0;i<100&&!frames.some(f=>f.type==='cable-line'&&f.line===2);i++)await delay(50);
  const front=frames.find(f=>f.type==='cable-line'&&f.line===1);
  const rear=frames.find(f=>f.type==='cable-line'&&f.line===2);
  assert.equal(front?.stage,'one-station');
  assert.equal(front?.flags.cableLine1Open,false);
  assert.equal(rear?.stage,'dormant');checks++;
  const saved=JSON.parse(await readFile(join(ledger,'cable-lines-v1.json'),'utf8'));
  assert.equal(saved.lines[1].state.stage,'one-station');
  assert.equal(saved.lines[1].state.impacts,0);
  assert.equal(saved.lines[1].openedAt,null);
  assert.equal(saved.lines[2].state.stage,'dormant');checks++;
 }
 console.log(JSON.stringify({status:'PASS',checks,entry:'ordinary town-preview + real mounted loopback Presence',domain:m.worldDomain,revision:m.worldRevision,rendered:false}));
}finally{
 if(ws&&ws.readyState!==WebSocket.CLOSED){ws.terminate();}
 if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await Promise.race([exited,delay(4000)]);}
 await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});
}
