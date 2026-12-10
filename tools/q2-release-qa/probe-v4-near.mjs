// From stdin in a verified, network-none, read-only rehearsal with its own tmpfs.
// No target-URL argument: never generate traffic against a remote service.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {candidateMotionCapability,readCandidateFoot,decodeCandidateNear} from './src/presence/candidate-motion-wire.ts';
import {writePresencePose,visitPresenceSnapshot} from './tools/voxel-tavern/town-blockout/town-presence-motion.ts';
const env=process.env, sha=process.argv[2], ws=[], sent=new Set(), deadline=AbortSignal.timeout(30000);
const tiers=[{minOnline:0,radius:80,hz:10},{minOnline:25,radius:64,hz:5},{minOnline:49,radius:48,hz:2.5}];
assert.match(sha,/^[0-9a-f]{40}$/);
for(const [k,v] of Object.entries({TOWN_RELEASE:sha,JA02_TAG:sha,UW4_MOUNTED_RELEASE:'on',PRESENCE_HOST:'127.0.0.1',PRESENCE_CANDIDATE_MOTION:'on',PRESENCE_SECURE_GUEST_COOKIE:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on'}))assert.equal(env[k],v,k);
assert.deepEqual(JSON.parse(env.PRESENCE_TIERS||'null'),tiers,'release tiers absent or differ from qualified policy');
assert.match(readFileSync('/proc/self/mountinfo','utf8'),/ \/tmp [^\n]* - tmpfs /);
const origin='http://127.0.0.1:'+Number(env.PRESENCE_PORT), endpoint=origin.replace('http:','ws:')+'/presence';
const health=await fetch(origin+'/healthz',{signal:deadline});assert.equal(health.status,200);assert.equal(await health.text(),'town-preview '+sha);
let feet=0, near=0, matches=0, topTier=false, failure;
async function join(i){
 const res=await fetch(origin+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'},signal:deadline});
 assert.ok(res.ok);const cookie=res.headers.getSetCookie()[0]?.split(';')[0];assert.ok(cookie);
 const socket=new WebSocket(endpoint,{headers:{Cookie:cookie}}), g={socket};ws.push(g);
 socket.on('error',e=>{failure=e});socket.once('open',()=>socket.send(JSON.stringify({type:'join',name:'nearQA'+i,candidateMotion:candidateMotionCapability})));
 socket.on('message',(raw,binary)=>{try{
  if(!binary){const m=JSON.parse(raw);if(m.type==='tier'||m.self)topTier||=m.tier===2;
   if(m.self){assert.equal(m.candidateMotion,candidateMotionCapability);assert.ok(m.persistentGuest&&m.clientLedGuestMotion&&m.worldDomain==='town'&&m.restoredWorldFoot);g.info=m;}return;}
  if(!g.info)return;
  const foot=readCandidateFoot(raw);if(foot&&foot.record.id===g.info.id&&sent.has(foot.record.id+':'+foot.record.seq))feet++;
  const decoded=decodeCandidateNear(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  if(decoded){near++;visitPresenceSnapshot(decoded,(id,_e,_n,_h,_y,seq)=>{if(id!==g.info.id&&sent.has(id+':'+seq))matches++;});}
 }catch(e){failure=e;}});
}
async function until(p){while(!p()){if(failure)throw failure;deadline.throwIfAborted();await delay(40);}}
try{
 for(let i=0;i<49;i+=7){await Promise.all(Array.from({length:7},(_,j)=>join(i+j)));await until(()=>ws.every(g=>g.info));}
 await until(()=>topTier);
 for(let seq=1;seq<=30&&!(feet&&matches);seq++){for(const {socket,info} of ws){
  const f=info.restoredWorldFoot, buf=new ArrayBuffer(12);writePresencePose({...f,east:f.east+.05*Math.sin(seq/4)},seq,new DataView(buf));
  sent.add(info.id+':'+seq);socket.send(buf);
 }await delay(100);if(failure)throw failure;}
 assert.ok(feet>0&&near>0&&matches>0,'no matched authoritative foot echo or observer near delivery');
 console.log(JSON.stringify({sha,tiers,ws:ws.length,actualTier:2,matchedFootEchoes:feet,nearFrames:near,matchedObserverRecords:matches,scope:'isolated negotiation/delivery only; not P95, public ingress or device certification'}));
}finally{for(const g of ws)g.socket.terminate();}
