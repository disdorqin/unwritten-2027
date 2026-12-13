/** Real original mounted Node authority + actual FormalPresence clients.
 * Localhost, disposable ledger. Synthetic input, NOT humans or 64 browsers.
 * Record protocol/AOI/capacity/recovery; no server-only CPU/FPS claims. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {WebSocket} from 'ws';
import {startPresence} from '../../src/presence/start';
import {isolatedAuthority} from './helpers/d-a05-isolated-authority';
import {createGoalBMountedPolicy} from '../../tools/voxel-tavern/town-blockout/goal-b-mounted-policy';
import {FormalPresenceClient,type SelfJoinInfo,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
import {MAX_SESSIONS,MAX_VISIBLE,RECORD_BYTES} from '../../src/presence/protocol';
import {candidateFootPrefix,readCandidateFoot,candidateNearMask,candidateNearLimit} from '../../src/presence/candidate-motion-wire';
const percentile=(a:number[],p:number)=>a.length?[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))]!:null;
/** Capacity checks alone do not certify the user-facing 100 ms near-record gate. */
function assertNearReleaseGate(s:{online:number;durationMs:number;matchedNearWsRecords:number;wsToNearObserverP95Ms:number|null}){
 assert(s.online===64&&s.durationMs>=60000,'near release gate requires the 64-guest 60 s stage');
 assert(s.matchedNearWsRecords>0&&s.wsToNearObserverP95Ms!==null&&Number.isFinite(s.wsToNearObserverP95Ms)&&s.wsToNearObserverP95Ms>=0,'near release gate requires matched WS records');
 assert(s.wsToNearObserverP95Ms<=100,'sent-to-near P95 '+s.wsToNearObserverP95Ms.toFixed(2)+' ms exceeds 100 ms');
}
test('near release gate refuses missing samples, short stages and excessive latency',()=>{
 const ok={online:64,durationMs:60000,matchedNearWsRecords:100,wsToNearObserverP95Ms:100};
 assertNearReleaseGate(ok);
 for(const bad of [{online:16},{durationMs:59999},{matchedNearWsRecords:0},{wsToNearObserverP95Ms:null},{wsToNearObserverP95Ms:NaN},{wsToNearObserverP95Ms:100.01}])assert.throws(()=>assertNearReleaseGate({...ok,...bad}));
});
async function until<T>(f:()=>T|undefined|Promise<T|undefined>,ms=20000):Promise<T>{
 const end=performance.now()+ms;
 while(performance.now()<end){const v=await f();if(v!==undefined)return v;await delay(30);}
 throw Error('real connection load timeout');
}
test('D-A05 real isolated mounted network 2/8/16/64, capacity and durable reconnect',{timeout:235000},async()=>{
 const optimized=process.env.D_A05_CANDIDATE_MOTION==='on';
 const fullDuration=Number(process.env.D_A05_LOAD_64_MS??60000);
 assert(Number.isInteger(fullDuration)&&fullDuration>=10000&&fullDuration<=60000);
 console.log('D_A05_LOAD_DURATION_MS '+fullDuration);
 const evidenceDir=process.env.DEVSPACE_MANAGED_TEMP?join(process.env.DEVSPACE_MANAGED_TEMP,'evidence'):undefined;
 if(evidenceDir)await mkdir(evidenceDir,{recursive:true});
 const dir=await mkdtemp(join(tmpdir(),'uw-d-network-load-'));
 const tiers=[{minOnline:0,radius:80,hz:10},{minOnline:25,radius:64,hz:5},{minOnline:49,radius:48,hz:2.5}];
 const env={PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',
  PRESENCE_GUEST_LEDGER_DIR:dir,TOWN_NIGHT_BEACON_RECEIPT:join(dir,'beacon.json'),
  TOWN_WEATHER_WARNING_RECEIPT:join(dir,'weather.json'),PRESENCE_CLIENT_LED_MOTION:'1',PRESENCE_CANDIDATE_MOTION:optimized?'on':'off',PRESENCE_TIERS:JSON.stringify(tiers)};
 const before=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let local:Awaited<ReturnType<typeof startPresence>>|undefined,remote:ReturnType<typeof isolatedAuthority>|undefined;
 const serverStats=()=>remote?remote.stats():local!.stats();
 let pump:ReturnType<typeof setInterval>|undefined;
 const sockets:WebSocket[]=[];
 const errors:string[]=[];
 type G={client:FormalPresenceClient;poll:boolean;info?:SelfJoinInfo;cookie:string;connectedAt?:number;joinMs?:number;
  sent:number;accepted:number;snapshots:number;snapshotBytes:number;lastSnapshot?:number;gaps:number[];pollMs:number[];
  maxActors:number;maxSnapshotRecords:number;active:boolean;lastZodiacAt?:number;zodiacGaps:number[];nearFrames:number;nearRecords:number;fullFrames:number;nearActorGaps:number[];actorTimes:Map<number,number>};
 const guests:G[]=[];
 // Source-to-observer delivery and source cadence are distinct from the
 // historical inter-update gap. Match the original sender and 16-bit seq;
 // never count a fabricated heartbeat, unmatched sample or POLL sender.
 const wsSent=new Map<number,Map<number,number>>(),lastWsSent=new Map<number,number>();
 const sourceGap:number[]=[],wsDelivery:number[]=[],wsEchoRtt:number[]=[];
 // Count delivered application text separately from binary snapshots; do not
 // conflate this with server egress (queued POLL replacements and time windows).
 const textTraffic=new Map<string,{frames:number;bytes:number}>();
 const loop=monitorEventLoopDelay({resolution:20});
 const observe=(g:G,b:Buffer)=>{
  if(optimized&&b[0]===candidateFootPrefix){const foot=readCandidateFoot(b);
   if(g.poll||!foot)errors.push('invalid compact foot');else {g.accepted++;
    const sent=wsSent.get(foot.record.id)?.get(foot.record.seq);if(sent!==undefined)wsEchoRtt.push(performance.now()-sent);}
   return;}
  const near=optimized&&(b[0]&candidateNearMask)!==0,count=near?b[0]&0x7f:b[0];
  if(b.length!==1+count!*RECORD_BYTES||near&&(g.poll||count>candidateNearLimit)){errors.push('invalid snapshot frame');return;}
  const now=performance.now();
  if(near){g.nearFrames++;g.nearRecords+=count;for(let i=0;i<count;i++){const id=b.readUInt16LE(1+i*RECORD_BYTES),at=g.actorTimes.get(id);
    const sent=wsSent.get(id)?.get(b.readUInt16LE(11+i*RECORD_BYTES));
    if(sent!==undefined)wsDelivery.push(now-sent);
    if(at!==undefined)g.nearActorGaps.push(now-at);g.actorTimes.set(id,now);}}
  else {g.fullFrames++;for(let i=0;i<count;i++)g.actorTimes.set(b.readUInt16LE(1+i*RECORD_BYTES),now);}if(g.lastSnapshot!==undefined)g.gaps.push(now-g.lastSnapshot);
  g.lastSnapshot=now;g.snapshots++;g.snapshotBytes+=b.length;
  g.maxSnapshotRecords=Math.max(g.maxSnapshotRecords,count!);
  if(count!>MAX_VISIBLE+1)errors.push('snapshot exceeded interest cap');
 };
 const observeText=(g:G,t:string)=>{
  try{const m=JSON.parse(t);if(m.type==='world-domain-foot'&&m.domain==='town'&&m.revision===0)g.accepted++;
   const kind=String(m.kind??m.type??'unknown');const key=(g.poll?'poll:':'ws:')+kind;
   if(kind==='zodiac-star-runtime'||kind==='zodiac-star-heartbeat'){const at=performance.now();if(g.lastZodiacAt!==undefined)g.zodiacGaps.push(at-g.lastZodiacAt);g.lastZodiacAt=at;}
   const row=textTraffic.get(key)??{frames:0,bytes:0};row.frames++;row.bytes+=Buffer.byteLength(t);textTraffic.set(key,row);
  }
  catch{errors.push('malformed server text');}
 };
 try{
  if(process.env.D_A05_SPLIT_AUTHORITY==='on')remote=isolatedAuthority();
  else local=await startPresence(undefined,0,{createCablePolicy:context=>createGoalBMountedPolicy(context)});
  const origin='http://127.0.0.1:'+(remote?await remote.port():local!.address().port);
  function add(i:number){
   const poll=i%8===1,created=performance.now();
   const g:G={client:null as unknown as FormalPresenceClient,poll,cookie:'',sent:0,accepted:0,snapshots:0,snapshotBytes:0,gaps:[],pollMs:[],maxActors:0,maxSnapshotRecords:0,active:true,zodiacGaps:[],nearFrames:0,nearRecords:0,fullFrames:0,nearActorGaps:[],actorTimes:new Map()};
   g.client=new FormalPresenceClient({name:'Dload-'+i,origin,knownDomains:new Set(['town']),visibility:()=> 'visible',candidateMotion:optimized,
    fetchImpl:async(input,init)=>{
     const headers=new Headers(init?.headers);if(g.cookie)headers.set('cookie',g.cookie);
     const start=performance.now(),url=typeof input==='string'?new URL(input,origin):input;
     const r=await fetch(url,{...init,headers});const c=r.headers.get('set-cookie');if(c)g.cookie=c.split(';')[0]!;
     if(String(url).endsWith('/presence/poll')||String(url).endsWith('/presence/poll/join')){
      if(String(url).endsWith('/presence/poll')){
       g.pollMs.push(performance.now()-start);
       try{const x=JSON.parse(String(init?.body??'{}'));if(x.state){const b=Buffer.from(x.state,'base64');if(b.length!==12)errors.push('POLL input not 12B');g.sent++;}}catch{errors.push('invalid POLL request');}
      }
      if(r.ok){const d=await r.clone().json() as {messages?:{t:string;d:string}[]};
       for(const m of d.messages??[]){if(m.t==='bin')observe(g,Buffer.from(m.d,'base64'));else if(m.t==='text')observeText(g,m.d);}
      }
     }
     return r;
    },
    socketFactory:url=>{
     if(poll)throw Error('explicit existing POLL fallback load');
     const ws=new WebSocket(url,{headers:g.cookie?{cookie:g.cookie}:{}});sockets.push(ws);
     const send=ws.send.bind(ws);
     ws.send=((d:any,...args:any[])=>{if(typeof d!=='string'){
       const b=Buffer.from(d instanceof ArrayBuffer?new Uint8Array(d):d);if(b.length!==12)errors.push('WS input not 12B');g.sent++;
       if(b.length===RECORD_BYTES&&g.info){const id=g.info.id,seq=b.readUInt16LE(10),at=performance.now(),old=lastWsSent.get(id);
        if(old!==undefined)sourceGap.push(at-old);lastWsSent.set(id,at);
        let ring=wsSent.get(id);if(!ring)wsSent.set(id,ring=new Map());ring.delete((seq-64)&65535);ring.set(seq,at);}
      }return send(d,...args as []);}) as typeof ws.send;
     ws.on('message',(d,binary)=>{const b=Array.isArray(d)?Buffer.concat(d):Buffer.from(d as any);if(binary)observe(g,b);else observeText(g,b.toString());});
     return ws as unknown as WebSocketLike;
    },
    onSelfJoin:i=>{g.info=i;g.connectedAt=performance.now();g.joinMs??=g.connectedAt-created;}
   });
   guests.push(g);g.client.connect();return g;
  }
  let last=performance.now();
  pump=setInterval(()=>{
   const now=performance.now(),dt=Math.min(.25,(now-last)/1000);last=now;
   for(const [i,g] of guests.entries()){
    if(!g.active||!g.info?.restoredWorldFoot)continue;
    const f=g.info.restoredWorldFoot;
    // Small movements around original durable plaza arrival, not arbitrary
    // teleport to another zone or fabricated story entitlement.
    const east=f.east+.3*Math.sin(now/1100+i*.21),north=f.north+.25*Math.cos(now/1300+i*.16);
    g.client.sample(true,east,north,f.height,f.yaw);g.client.update(dt);
    g.maxActors=Math.max(g.maxActors,g.client.remoteActors().length);
   }
  },100);
  const stages:any[]=[];
  for(const target of [2,8,16,64]){
   while(guests.length<target){const start=guests.length;for(let i=start;i<Math.min(start+8,target);i++)add(i);
    await until(()=>guests.slice(start).every(g=>g.info&&g.info.persistentGuest&&g.info.clientLedGuestMotion)?true:undefined,30000);}
   await until(async()=>(await serverStats()).online===target?true:undefined);
   await until(()=>guests.every(g=>g.accepted>0&&g.snapshots>0&&g.client.remoteActors().length>0)?true:undefined,20000);
   assert.equal(new Set(guests.map(g=>g.client.id)).size,target);
   assert(guests.every(g=>g.info?.worldDomain==='town'&&g.info?.worldRevision===0&&g.cookie));
   const start=performance.now(),duration=target===64?fullDuration:4000;
   const deliveryAt=wsDelivery.length,sourceAt=sourceGap.length,echoAt=wsEchoRtt.length;
   const priorText=new Map([...textTraffic].map(([k,v])=>[k,{...v}]));
   const prior=guests.map(g=>({sent:g.sent,accepted:g.accepted,snapshots:g.snapshots,bytes:g.snapshotBytes,gaps:g.gaps.length,pollMs:g.pollMs.length,zodiacGaps:g.zodiacGaps.length,nearFrames:g.nearFrames,nearRecords:g.nearRecords,fullFrames:g.fullFrames,nearActorGaps:g.nearActorGaps.length}));
   await remote?.begin();loop.reset();loop.enable();
   const egress:number[]=[],memory:number[]=[],tiersSeen=new Set<number>();
   while(performance.now()-start<duration){
    await delay(500);
    const s=await serverStats();assert.equal(s.online,target);
    egress.push(s.egressBytesPerSecond);tiersSeen.add(s.tier);memory.push(process.memoryUsage().rss);
   }
   loop.disable();const isolated=await remote?.end();
   const diffs=guests.map((g,i)=>({sent:g.sent-prior[i]!.sent,accepted:g.accepted-prior[i]!.accepted,snapshots:g.snapshots-prior[i]!.snapshots,bytes:g.snapshotBytes-prior[i]!.bytes,
     gaps:g.gaps.slice(prior[i]!.gaps),pollMs:g.pollMs.slice(prior[i]!.pollMs),zodiacGaps:g.zodiacGaps.slice(prior[i]!.zodiacGaps),nearFrames:g.nearFrames-prior[i]!.nearFrames,nearRecords:g.nearRecords-prior[i]!.nearRecords,fullFrames:g.fullFrames-prior[i]!.fullFrames,nearActorGaps:g.nearActorGaps.slice(prior[i]!.nearActorGaps)}));
   assert(diffs.every(d=>d.sent>0&&d.accepted>0&&d.snapshots>0));
   assert(guests.every(g=>g.client.onlineCount===target&&g.client.remoteActors().length<=MAX_VISIBLE));
   const sum=(k:'sent'|'accepted'|'snapshots'|'bytes')=>diffs.reduce((n,d)=>n+d[k],0);
   const result={online:target,ws:guests.filter(g=>!g.poll).length,poll:guests.filter(g=>g.poll).length,durationMs:performance.now()-start,
    tiersSeen:[...tiersSeen],sent12B:sum('sent'),acceptedPoseEchoes:sum('accepted'),snapshots:sum('snapshots'),snapshotBytes:sum('bytes'),
    nearFrames:diffs.reduce((n,d)=>n+d.nearFrames,0),nearRecords:diffs.reduce((n,d)=>n+d.nearRecords,0),fullFrames:diffs.reduce((n,d)=>n+d.fullFrames,0),nearActorGapP95Ms:percentile(diffs.flatMap(d=>d.nearActorGaps),.95),
    wsInputGapP95Ms:percentile(sourceGap.slice(sourceAt),.95),wsToNearObserverP95Ms:percentile(wsDelivery.slice(deliveryAt),.95),matchedNearWsRecords:wsDelivery.length-deliveryAt,
    wsAcceptedEchoRttP95Ms:percentile(wsEchoRtt.slice(echoAt),.95),
    wsSnapshotGapP95Ms:percentile(diffs.flatMap((d,i)=>guests[i]!.poll?[]:d.gaps),.95),
    pollSnapshotGapP95Ms:percentile(diffs.flatMap((d,i)=>guests[i]!.poll?d.gaps:[]),.95),
    pollHttpHeadersP95Ms:percentile(diffs.flatMap(d=>d.pollMs),.95),
    serverEgressP95BytesPerSecond:percentile(egress,.95),serverEgressMaxBytesPerSecond:Math.max(...egress),
    combinedNodeEventLoopP95Ms:remote?null:loop.percentile(95)/1e6,combinedNodeRssMaxMiB:remote?null:Math.max(...memory)/1024**2,
    ...(isolated?{serverProcess:isolated,clientProcessLoopP95Ms:loop.percentile(95)/1e6}:{}),
    maxVisibleActors:Math.max(...guests.map(g=>g.maxActors)),maxSnapshotRecords:Math.max(...guests.map(g=>g.maxSnapshotRecords)),
    zodiacGapP95Ms:percentile(diffs.flatMap(d=>d.zodiacGaps),.95),zodiacGapMaxMs:Math.max(0,...diffs.flatMap(d=>d.zodiacGaps)),
    deliveredTextByKind:[...textTraffic].map(([kind,v])=>({kind,frames:v.frames-(priorText.get(kind)?.frames??0),bytes:v.bytes-(priorText.get(kind)?.bytes??0)})).filter(r=>r.frames>0).sort((a,b)=>b.bytes-a.bytes)};
   stages.push(result);console.log('D_A05_LOAD_STAGE '+JSON.stringify(result));
   if(evidenceDir)await writeFile(join(evidenceDir,'d-a05-real-connection-load-progress.json'),JSON.stringify({stages,requestedFullDurationMs:fullDuration,complete:false},null,2));
  }
  // The real server rejects the 65th WebSocket upgrade, not an invented
  // local count. No additional guest or live production traffic.
  const over=await new Promise<number>((resolve,reject)=>{
   const ws=new WebSocket(origin.replace('http:','ws:')+'/presence');
   ws.on('unexpected-response',(_req,res)=>{res.resume();resolve(res.statusCode??0);ws.terminate();});
   ws.on('open',()=>{ws.terminate();reject(Error('65th peer accepted'));});
   ws.on('error',()=>{});
   setTimeout(()=>reject(Error('capacity check timeout')),5000).unref();
  });
  assert.equal(over,503);assert.equal((await serverStats()).online,MAX_SESSIONS);
  const gone=guests.at(-1)!;gone.active=false;gone.client.close();
  await until(async()=>(await serverStats()).online===63?true:undefined);
  const a=guests[0]!,cookie=a.cookie,oldInfo=a.info,oldId=a.client.id;
  a.client.recoverAuthority();
  // Durable recovery can deliberately rejoin on POLL before another WS join.
  // Success requires a fresh authoritative join, not a particular transport.
  await until(()=>a.info!==oldInfo&&a.info?.worldRevision===0&&
    (a.client.currentStatus==='connected'||a.client.currentStatus==='polling')?true:undefined,20000);
  assert.equal(a.client.id,oldId);assert.equal(a.cookie,cookie);
  assert.equal(a.info!.worldDomain,'town');assert(a.info!.restoredWorldFoot);
  await until(async()=>(await serverStats()).online===63?true:undefined);
  assert.deepEqual(errors,[]);
  if(optimized)assert(stages.at(-1).nearFrames>0&&(await serverStats()).candidateFootFrames>0,'candidate wire not exercised');
  const report={stages,optimized,wire:await serverStats(),requestedFullDurationMs:fullDuration,tiers,capacity65Http:over,recoveredPersistentGuest:true,recoveryTransport:a.client.transportKind,afterReconnect:(await serverStats()).online,
    localhost:true,actualMountedPolicy:true,syntheticClients:true,realBrowsers:0,serverOnlyCpu:remote?stages.at(-1).serverProcess.cpuOneCorePercent:null,errors};
  if(evidenceDir)await writeFile(join(evidenceDir,'d-a05-real-connection-load.json'),JSON.stringify(report,null,2));
  console.log('D_A05_REAL_LOAD '+JSON.stringify(report));
  if(process.env.D_A05_RELEASE_GATE==='on')assertNearReleaseGate(stages.at(-1));
 }finally{
  if(pump)clearInterval(pump);loop.disable();for(const g of guests)g.client.close();
  for(const s of sockets)s.terminate();await local?.close();await remote?.close();
  for(const [k,v] of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  await rm(dir,{recursive:true,force:true});
 }
});
