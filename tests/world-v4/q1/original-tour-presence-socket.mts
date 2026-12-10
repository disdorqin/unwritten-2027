import {originalTourStationSupport} from '../../../src/presence/policy/original-tour-station-support.ts';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';import assert from 'node:assert/strict';import {once} from 'node:events';import {mkdtempSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createRequire} from 'node:module';
const R=process.env.F1_FORMAL_ROOT||process.cwd(),original=process.env.F1_ORIGINAL_ROOT||R;
const require=createRequire(R+'/package.json'),{WebSocket}=require('ws');
const {createPresenceServer}=await import(pathToFileURL(R+'/src/presence/server.ts').href),{createAnonymousGuestLedger}=await import(pathToFileURL(R+'/src/presence/anonymous-guest-ledger.ts').href);
const {defaultPresenceWorldDomains,worldFootToPresenceLocal}=await import(pathToFileURL(R+'/src/presence/world-domain-registry.ts').href);
const {createTourRailRide}=await import(pathToFileURL(original+'/src/client/engine/world/tour-rail-ride.ts').href),{tourRailClock}=await import(pathToFileURL(original+'/src/shared/world-v4/tour-rail-clock.ts').href);
const rail=JSON.parse(readFileSync(original+'/assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json','utf8'));const stops=rail.stops.map((s:any)=>({...s,distance:tourRailClock.distances[s.id]}));
const epoch=Date.UTC(2026,0,1),clockAt=(ms:number)=>createTourRailRide(rail.route.samples,stops,tourRailClock.length,()=>ms);
let ms=epoch;const dir=mkdtempSync(join(tmpdir(),'f1-native-network-')),ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
const {SupportIndex}=await import(pathToFileURL(original+'/src/client/engine/physics/support.ts').href);
const {parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(original+'/src/client/engine/physics/collision-sidecar.ts').href);
const chunk=JSON.parse(readFileSync(original+'/assets-source/world-v4/legacy/q1/railway/town-rail.chunk.json','utf8')),inst=chunk.instances[0],raw=readFileSync(original+'/'+rail.asset.collision.source);
assert.equal(createHash('sha256').update(raw).digest('hex'),rail.asset.collision.sha256);
const support=toSupportColliders(parseCollisionSidecar(JSON.parse(raw.toString()),inst.assetId),inst.instanceId,inst.transform,{domainId:'town'});assert(!support.truncated);
const index=new SupportIndex();for(const c of [...support.floors,...support.blockers])index.insert(c);for(const s of support.surfaces)index.registerSurface(s);
const stand=originalTourStationSupport(index,()=>true,{radius:.27,height:1.8});
const first=stops[1],second=stops[2];assert(stand(first.east,first.north,first.ground));const at=clockAt(ms);for(let i=0;i<1000&&at.currentStop?.id!==first.id;i++){ms+=250;at.update(.25);}assert.equal(at.currentStop?.id,first.id);
const source={east:first.east,north:first.north,height:first.ground,yaw:0};
// A saved station checkpoint and stepped wall clock are fixtures; station floors and obstruction use the actual original GLB collision sidecar.
const server=await createPresenceServer({worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',anonymousGuest:ledger,wallNow:()=>ms,originalTourRail:{clockAt,stand,nearStation:(e:number,n:number,h:number)=>stops.some((p:any)=>Math.hypot(p.east-e,p.north-n)<10&&Math.abs(p.ground-h)<3),exitable:(id:string)=>{const p=stops.find((s:any)=>s.id===id);return p&&[[2.25,0],[-2.25,0],[0,2.25],[0,-2.25]].some(([e,n])=>stand(p.east+e,p.north+n,p.ground));}}});
const url='http://127.0.0.1:'+server.address().port;
const post=(path:string,cookie?:string,body:unknown={},session?:string)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json','x-unwritten-guest':'1',...(cookie?{cookie}:{}),...(session?{'x-presence-session':session}:{})},body:JSON.stringify(body)});
const delay=(n:number)=>new Promise(r=>setTimeout(r,n));
let sock:any;
try{
 const response=await post('/presence/guest');assert.equal(response.status,204);const cookie=response.headers.get('set-cookie')!.split(';')[0],owner={},b=ledger.bind({headers:{cookie}},owner);assert(b);
 const c={...b.checkpoint,foot:source};assert(ledger.commit(b.principal,owner,b.checkpoint,c));ledger.release(b.principal,owner);
 sock=new WebSocket(url.replace('http:','ws:')+'/presence',{headers:{cookie}});let frames:any[]=[];
 sock.on('message',(m:any,binary:boolean)=>{if(!binary)frames.push(JSON.parse(m.toString()))});await once(sock,'open');
 const wait=async(fn:()=>any,label:string)=>{for(let i=0;i<100;i++){let v=fn();if(v)return v;await delay(20);}throw Error(label+'; received '+frames.slice(-10).map(f=>f.type+':'+(f.accepted??'')).join(','));};
 sock.send(JSON.stringify({type:'join',name:'rail-check'}));const hello=await wait(()=>frames.find(f=>f.self),'hello');assert.deepEqual(hello.restoredWorldFoot,source);assert.equal(hello.originalTourSupported,true);assert.equal(hello.originalTourRiding,false);
 const town=defaultPresenceWorldDomains.find((x:any)=>x.id==='town'),l=worldFootToPresenceLocal(town,source);const pose=Buffer.alloc(12);
 for(let i=0;i<3;i++)pose.writeUInt16LE(Math.round([l.east,l.north,l.height][i]*100),2+i*2);pose.writeUInt16LE(1,10);sock.send(pose);await delay(65);
 assert(await wait(()=>frames.find(f=>f.type==='tour-rail-dock'&&f.action==='board'),'native open station offer'));
 const revision=hello.worldRevision,evt=(action:string,sequence:number)=>({type:'event',kind:'tour-rail-action',action,revision,sequence});
 sock.send(JSON.stringify({...evt('board',1),foot:source}));await delay(45);assert(!frames.some(f=>f.type==='tour-rail-result'));
 sock.send(JSON.stringify(evt('board',1)));assert((await wait(()=>frames.find(f=>f.type==='tour-rail-result'),'board response')).accepted);
 const acquired=await wait(()=>frames.find(f=>f.type==='tour-rail-runtime'&&f.rideId),'seat cabin');ms+=16000;
 await wait(()=>frames.find(f=>f.type==='tour-rail-runtime'&&f.serverMs===ms),'moving seat');
 sock.send(JSON.stringify(evt('exit',2)));assert(!(await wait(()=>frames.find(f=>f.type==='tour-rail-result'&&f.sequence===2),'in-motion refusal')).accepted);
 sock.close();await once(sock,'close');await delay(150);
 const joined=await (await post('/presence/poll/join',cookie,{name:'rail-return'})).json() as any;assert(joined.session);
 const decode=(d:any)=>d.messages.filter((m:any)=>m.t==='text').map((m:any)=>JSON.parse(m.d));
 let seen=decode(joined);for(let k=0;k<10&&!seen.some((f:any)=>f.type==='tour-rail-runtime'&&f.rideId===acquired.rideId);k++){await delay(60);seen.push(...decode(await (await post('/presence/poll',cookie,{},joined.session)).json()));}
 assert(seen.some((f:any)=>f.type==='tour-rail-runtime'&&f.rideId===acquired.rideId),'same durable train lease after WS/POLL rebind');
 const arrival=clockAt(ms);for(let i=0;i<400&&arrival.currentStop?.id!==second.id;i++){ms+=250;arrival.update(.25);}assert.equal(arrival.currentStop?.id,second.id);
 const out=await (await post('/presence/poll',cookie,{events:[{t:'text',d:JSON.stringify(evt('exit',3))}]},joined.session)).json();
 seen=decode(out);for(let k=0;k<15&&!seen.some((f:any)=>f.type==='tour-rail-result'&&f.sequence===3);k++){await delay(35);seen.push(...decode(await (await post('/presence/poll',cookie,{},joined.session)).json()));}
 assert(seen.some((f:any)=>f.type==='tour-rail-result'&&f.sequence===3&&f.accepted),'arrival exit');
 assert(seen.some((f:any)=>f.type==='world-domain-foot'&&Math.hypot(f.foot.east-second.east,f.foot.north-second.north)<2.3));
 await post('/presence/poll/leave',cookie,{},joined.session);
 console.log('mounted real Presence socket: WS board→moving runtime→mid-ride exit refusal→disconnect→POLL same ticket→next-stop atomic landing; real original station support; synthetic saved start and stepped clock, not browser play');
}finally{sock?.terminate();await server.close();ledger.close();}
