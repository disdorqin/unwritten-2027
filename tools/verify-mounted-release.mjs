import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';

const root=fileURLToPath(new URL('../',import.meta.url));
const release=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
await mkdir(join(root,'.evidence'),{recursive:true});
const temp=await mkdtemp(join(root,'.evidence','mounted-release-'));
const guest=join(temp,'guest');await mkdir(guest);
const env={...process.env,TOWN_RELEASE:release,PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',
 PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_WAKE_FRONT_ON_START:'on',
 PRESENCE_GUEST_LEDGER_DIR:guest,TOWN_NIGHT_BEACON_RECEIPT:join(guest,'beacon.json'),
 TOWN_WEATHER_WARNING_RECEIPT:join(guest,'weather.json'),TEST_FIREWORKS:'off'};
for(const key of ['PRESENCE_MOUNTAIN_PORT','PRESENCE_WEST_PORT','PRESENCE_SUMMIT_PORT','PRESENCE_SKY_PORT','PRESENCE_MINE_PORT','PRESENCE_MINE2_PORT','PRESENCE_SUMMIT_PASSPORT','OWNER_KEY'])delete env[key];
let child,socket,out='',checks=0;
try{
 child=spawn(process.execPath,['--import','tsx','tools/start-town-mounted-release.ts'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
 for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{out=(out+b.toString()).slice(-20000);});
 const end=Date.now()+210000;let m;
 while(!(m=out.match(/Mounted release ready: (\d+)/))){
  assert.equal(child.exitCode,null,out);
  if(Date.now()>end)throw Error('release boot timeout '+out);
  await delay(150);
 }
 const base='http://127.0.0.1:'+m[1];
 const request=(p,i)=>fetch(base+p,{signal:AbortSignal.timeout(10000),...i});
 const health=await request('/healthz');assert.equal(health.status,200);assert.equal(await health.text(),'town-preview '+release);checks++;
 const issue=await request('/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(issue.status,204);
 const cookie=issue.headers.get('set-cookie');assert.match(cookie,/; Secure(?:;|$)/);assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);checks++;
 const forbidden=await request('/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1',origin:'https://untrusted.invalid'}});
 assert.equal(forbidden.status,403);checks++;
 socket=new WebSocket(base.replace('http:','ws:')+'/presence',{headers:{cookie:cookie.split(';')[0]}});
 const frames=[];socket.on('message',(b,binary)=>{if(!binary)frames.push(JSON.parse(b.toString()));});
 await once(socket,'open');socket.send(JSON.stringify({type:'join',name:'Release-smoke'}));
 for(let i=0;i<100&&!frames.some(f=>f.type==='cable-line'&&f.line===2);i++)await delay(100);
 const self=frames.find(f=>f.type==='join'&&f.self);assert.equal(self?.persistentGuest,true);assert.equal(self?.worldDomain,'town');assert.equal(self?.worldRevision,0);checks++;
 const front=frames.find(f=>f.type==='cable-line'&&f.line===1),rear=frames.find(f=>f.type==='cable-line'&&f.line===2);
 assert.equal(front?.stage,'one-station');assert.equal(front?.flags.cableLine1Open,false);assert.equal(rear?.stage,'dormant');checks++;
 const saved=JSON.parse(await readFile(join(guest,'cable-lines-v1.json'),'utf8'));
 assert.equal(saved.lines[1].state.stage,'one-station');assert.equal(saved.lines[1].state.impacts,0);assert.equal(saved.lines[1].openedAt,null);checks++;
 assert.equal((await request('/src/presence/start.ts')).status,404);checks++;
 // Real WS and POLL clients share one mounted authority but never a credential.
 const issue2=await request('/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(issue2.status,204);
 const cookie2=issue2.headers.get('set-cookie').split(';')[0];
 assert.notEqual(cookie2,cookie.split(';')[0]);
 const post=(p,credential,body={},session)=>request(p,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(credential?{cookie:credential}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
 const poll=await post('/presence/poll/join',cookie2,{name:'Release-poll'});
 assert.equal(poll.status,200);
 const joined=await poll.json(),second=joined.messages.filter(f=>f.t==='text').map(f=>JSON.parse(f.d)).find(f=>f.type==='join'&&f.self);
 assert.equal(second?.persistentGuest,true);assert.equal(second?.worldDomain,'town');assert.equal(second?.worldRevision,0);checks++;
 assert.equal((await post('/presence/poll',cookie.split(';')[0],{},joined.session)).status,401);
 assert.equal((await post('/presence/poll',undefined,{},joined.session)).status,401);checks++;
 assert.equal((await post('/presence-sky/poll/join',cookie2,{name:'Forged-sky'})).status,403);checks++;
 const pollFrame=await post('/presence/poll',cookie2,{},joined.session);
 assert.equal(pollFrame.status,200);
 assert.equal((await post('/presence/poll/leave',cookie2,{},joined.session)).status,200);checks++;
 const reissue=await post('/presence/guest',cookie2);
 assert.equal(reissue.status,204);assert.equal(reissue.headers.get('set-cookie'),null);checks++;
 const rejoin=await post('/presence/poll/join',cookie2,{name:'Release-rejoin'});
 assert.equal(rejoin.status,200);
 const recovered=await rejoin.json();
 assert.equal(recovered.messages.filter(f=>f.t==='text').map(f=>JSON.parse(f.d)).find(f=>f.type==='join'&&f.self)?.worldDomain,'town');
 assert.equal((await post('/presence/poll/leave',cookie2,{},recovered.session)).status,200);checks++;
 console.log(JSON.stringify({status:'PASS',checks,release,mode:'mounted release process on isolated loopback',actualTLS:false,docker:false,rendered:false}));
}finally{
 if(socket&&socket.readyState!==WebSocket.CLOSED)socket.terminate();
 if(child&&child.exitCode===null){const exited=once(child,'exit');child.kill();await Promise.race([exited,delay(4000)]);}
 await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});
}
