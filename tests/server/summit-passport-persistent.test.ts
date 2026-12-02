import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import type {IncomingMessage} from 'node:http';
import {WebSocket} from 'ws';
import {createPresenceServer} from '../../src/presence/server';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createSummitPassportFileStore} from '../../src/presence/summit-passport-store';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal} from '../../src/presence/world-domain-registry';
import {readSummitPassportReply} from '../../src/shared/summit-passport';
import {createUndergroundInventoryStore} from '../../src/presence/underground-inventory-store';
import {summitWingRackStand} from '../../src/shared/summit-wing-pickup';
test('unified passport trusts only durable principal and fresh accepted walking records',{timeout:20000},async()=>{
 const root=await mkdtemp(join(tmpdir(),'unwritten-stamps-')),dir=join(root,'summit-passports');await mkdir(dir);
 let ledger:ReturnType<typeof createAnonymousGuestLedger>,server:Awaited<ReturnType<typeof createPresenceServer>>|undefined,ws:WebSocket|undefined;
 const cloud={east:306,north:659,height:347,yaw:0},summit={east:350,north:1674,height:800,yaw:0},registrar={east:362.5,north:1690,height:800,yaw:0};
 const wing={east:300+summitWingRackStand.east,north:676+summitWingRackStand.north,height:summitWingRackStand.height,yaw:0};
 const allowed=[cloud,summit,registrar,wing];let frames:any[]=[];
 async function boot(){ledger=createAnonymousGuestLedger(root,{secureCookie:false});server=await createPresenceServer({host:'127.0.0.1',port:0,worldDomains:defaultPresenceWorldDomains,defaultWorldDomain:'town',worldDomainEndpoints:[{path:'/presence-mountain',domainId:'mountain'}],anonymousGuest:ledger,mountedGuestMotion:{initialFoot:{east:1,north:1,height:1,yaw:0},supportsStep:(d,f,t)=>allowed.some(p=>Math.hypot(p.east-t.east,p.north-t.north,p.height-t.height)<.04&&Math.hypot(p.east-f.east,p.north-f.north,p.height-f.height)<.04)},summitPassportHost:{cloudDeckHeight:347,resolvePosition:()=>undefined,persistence:{resolveProfileKey:()=>undefined,store:createSummitPassportFileStore(dir)}},summitWingInventory:{store:createUndergroundInventoryStore(root),supportsFoot:p=>Math.hypot(p.east-wing.east,p.north-wing.north,p.height-wing.height)<.05},connectionLog(){}});}
 const url=()=> 'http://127.0.0.1:'+server!.address().port;
 async function issue(){const r=await fetch(url()+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(r.status,204);return r.headers.get('set-cookie')!.split(';')[0]!;}
 function place(cookie:string,domain:string,foot:typeof cloud){const owner={},auth=ledger.bind({headers:{cookie}} as IncomingMessage,owner)!;assert.ok(auth);assert.ok(ledger.commit(auth.principal,owner,auth.checkpoint,{domain,revision:auth.checkpoint.revision+1,foot}));ledger.release(auth.principal,owner);}
 async function until<T>(f:()=>T|undefined){for(let i=0;i<200;i++){const x=f();if(x!==undefined)return x;await new Promise(r=>setTimeout(r,12));}throw Error(JSON.stringify(frames.slice(-4)));}
 async function connect(cookie:string){frames=[];ws=new WebSocket(url().replace('http:','ws:')+'/presence',{headers:{cookie}});ws.on('message',(r,b)=>{if(!b)frames.push(JSON.parse(r.toString()));});await once(ws,'open');ws.send(JSON.stringify({type:'join',name:'same-name',passportCredential:'forged'}));const hello=await until(()=>frames.find(f=>f.self));assert.equal(hello.summitPassport,true);assert.equal(hello.passportCredential,undefined);}
 async function disconnect(){if(ws){const done=once(ws,'close');ws.terminate();await done;ws=undefined;await new Promise(r=>setTimeout(r,35));}}
 async function close(){await disconnect();await server?.close();server=undefined;}
 async function pose(domain:string,p:typeof cloud){const d=defaultPresenceWorldDomains.find(x=>x.id===domain)!,local=worldFootToPresenceLocal(d,p)!;const b=Buffer.alloc(12);[0,Math.round(local.east*100),Math.round(local.north*100),Math.round(local.height*100),0,1].forEach((v,i)=>b.writeUInt16LE(v,i*2));ws!.send(b);await until(()=>frames.find(f=>f.type==='world-domain-foot'));}
 async function stamp(action:string,claimWing=false){const index=frames.length;ws!.send(JSON.stringify({type:'event',kind:'summit-passport',action,...(claimWing?{claimWing:true}:{}),profileKey:'forged',progress:{snowWingEligible:true}}));return until(()=>frames.slice(index).map(readSummitPassportReply).find(Boolean));}
 try{await boot();const first=await issue(),other=await issue();place(first,'mountain',cloud);await connect(first);
 assert.equal((await stamp('cloud-stamp')).result,'position');await pose('mountain',cloud);assert.equal((await stamp('cloud-stamp')).progress.cloudStamped,true);
 await disconnect();place(first,'summit',registrar);await connect(first);await pose('summit',registrar);assert.equal((await stamp('register-summit')).result,'previous-stamp');
 await disconnect();place(first,'summit',summit);await connect(first);await pose('summit',summit);assert.equal((await stamp('summit-stamp')).progress.summitStamped,true);
 await disconnect();place(first,'summit',registrar);await connect(first);await pose('summit',registrar);assert.equal((await stamp('register-summit')).progress.snowWingEligible,true);
 assert.equal((await stamp('status',true)).result,'position');
 await disconnect();place(first,'summit',wing);await connect(first);await pose('summit',wing);
 assert.equal((await stamp('status',true)).progress.snowWingClaimed,true);
 assert.equal((await stamp('status',true)).progress.snowWingClaimed,true);
 await close();await boot();await connect(first);const restored=await stamp('status');assert.equal(restored.progress.snowWingEligible,true);assert.equal(restored.progress.snowWingClaimed,true);
 await disconnect();await connect(other);assert.equal((await stamp('status',true)).result,'previous-stamp');assert.equal((await stamp('status')).progress.snowWingClaimed,false);
 }finally{await close();await rm(root,{recursive:true,force:true});}
});
