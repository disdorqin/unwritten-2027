import assert from 'node:assert/strict';
import {test} from 'node:test';
import {deferOriginalDeepPress,takeOriginalDeepPress} from '../../src/client/engine/network/original-deep-press';
import {FormalPresenceClient,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
import type {DeepGameplayView} from '../../src/client/engine/network/underground-deep-gameplay';
import {r30DeepFrames,r30LayerWorld} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';

const domain='underground/palace',foot={...r30LayerWorld(r30DeepFrames.minus190,{east:-1.05,north:120,height:-2.4}),yaw:0};
const guardian={pose:'fighting',stage:1,stageRemaining:30,stageHealth:30,handCue:false,coreWindow:'stone',vaultDoorOpen:false,coreChamberDoorOpen:false} as const;
const view:DeepGameplayView={guardian,heldPickaxe:true,ammo:40,vault:{open:false,navigationClaimed:false}};
const click={action:'guardian',operation:'strike',targetId:'guardian/joint-left'};
const context={domain,revision:4,session:'same-session',peerId:7,now:1000,foot};

test('deferred deep E retains only exact current phase, same peer/session/revision/foot for at most 500ms',()=>{
 const p=deferOriginalDeepPress(click,view,context);assert(p);
 assert.deepEqual(takeOriginalDeepPress(p,view,{...context,now:1500}),click);
 for(const altered of [{now:1501},{now:999},{session:'next'},{peerId:8},{revision:5},{domain:'underground/mine'},{foot:{...foot,east:foot.east+.001}},{foot:{...foot,yaw:.001}}])
  assert.equal(takeOriginalDeepPress(p,view,{...context,...altered}),undefined);
 assert.equal(takeOriginalDeepPress(p,{...view,guardian:{...guardian,pose:'transitioning',stage:2}},context),undefined);
 assert.equal(takeOriginalDeepPress(p,{...view,heldPickaxe:false},context),undefined);
 assert.equal(deferOriginalDeepPress({action:'vault',operation:'claim-navigation-core'},view,context),undefined);
 const open:DeepGameplayView={...view,vault:{open:true,navigationClaimed:false}};
 const claim=deferOriginalDeepPress({action:'vault',operation:'claim-navigation-core'},open,context);assert(claim);
 assert.equal(takeOriginalDeepPress(claim,{...open,vault:{open:true,navigationClaimed:true}},context),undefined);
 const ice:DeepGameplayView={...view,guardian:{...guardian,stage:3,coreWindow:'ice'}};
 const throwIce=deferOriginalDeepPress({action:'snow-combat',operation:'throw',direction:{east:0,north:1,height:0}},ice,context);
 assert(throwIce);assert.equal(takeOriginalDeepPress(throwIce,{...ice,guardian:{...ice.guardian!,coreWindow:'stone'}},context),undefined);
});

class FailSocket implements WebSocketLike {
 readyState=0;bufferedAmount=0;binaryType='binary';
 onmessage:null|((e:{data:ArrayBuffer|string})=>void)=null;
 onclose:null|(()=>void)=null;onerror:null|((e?:unknown)=>void)=null;onopen:null|(()=>void)=null;
 send(_data:ArrayBuffer|string){}close(){this.readyState=3;this.onclose?.();}
}
const msg=(state:Record<string,unknown>,version=1)=>({t:'text',d:JSON.stringify({type:'event',kind:'underground-runtime',state:{domainId:domain,domainRevision:4,playerId:'a'.repeat(32),version,protectedMotion:{locked:false,arrival:null},held:'pickaxe',snowCombat:{ammo:40},vault:{open:false,navigationClaimed:false},...state}})});
const join={t:'text',d:JSON.stringify({type:'join',id:7,name:'Vault test',self:true,epochMs:1795850000000,persistentGuest:true,worldDomain:domain,worldRevision:4,clientLedGuestMotion:true,worldResumeToken:'A'.repeat(43),restoredWorldFoot:foot,undergroundMotionSupported:true})};
const wait=async(done:()=>boolean)=>{for(let k=0;k<220&&!done();k++)await new Promise(r=>setTimeout(r,10));assert(done(),'POLL condition not reached');};

for(const scenario of ['deliver','moved-returned','expired','new-stage','failed-response'] as const)test('ordinary deep E over actual client POLL: '+scenario,{timeout:6000},async()=>{
 let now=1000,release:()=>void=()=>{},active=0,maxFlight=0;
 const sent:{state?:string;events?:{d:string}[]}[]=[];
 const client=new FormalPresenceClient({name:'Vault test',origin:'http://127.0.0.1:8090',now:()=>now,knownDomains:new Set([domain]),visibility:()=> 'visible',
  socketFactory:()=>{const s=new FailSocket();queueMicrotask(()=>s.close());return s;},
  fetchImpl:async(input,opts)=>{
   const path=new URL(String(input),'http://127.0.0.1:8090').pathname;
   if(path==='/presence/guest')return new Response(null,{status:204});
   if(path==='/presence/poll/join')return Response.json({session:'same-deep-session',messages:[join,msg({guardian})]});
   if(path!=='/presence/poll')return new Response(null,{status:204});
   active++;maxFlight=Math.max(maxFlight,active);sent.push(JSON.parse(String(opts?.body)));const first=sent.length===1;
   if(first)await new Promise<void>(r=>{release=r;});
   active--;
   if(first&&scenario==='failed-response')return new Response(null,{status:500});
   if(first&&scenario==='new-stage')return Response.json({messages:[msg({guardian:{...guardian,pose:'transitioning',stage:2}},2)]});
   return Response.json({messages:[]});
  }});
 try{
  client.connect();await wait(()=>active===1);
  assert.equal(client.undergroundDeepGameplay?.guardian?.stage,1);
  const sample=(e=foot.east)=>client.sample(true,e,foot.north,foot.height,foot.yaw);
  sample();assert(client.requestUndergroundDeepGameplay(click));assert.equal(client.requestUndergroundDeepGameplay(click),false);
  assert.equal(sent.length,1);
  if(scenario==='moved-returned'){sample(foot.east+.1);sample();}
  if(scenario==='expired')now+=501;
  release();await wait(()=>sent.length>=2);
  const events=sent.flatMap(p=>p.events??[]).map(m=>JSON.parse(m.d)).filter(m=>m.kind==='underground-action');
  if(scenario==='deliver'){
   assert.equal(events.length,1);assert.deepEqual(events[0],{type:'event',kind:'underground-action',domainRevision:4,sequence:1,intent:click});
   assert.equal(Buffer.from(sent[1]!.state??'','base64').byteLength,12);
  }else assert.equal(events.length,0);
  assert.equal(maxFlight,1,'single HTTP authority channel');
 }finally{release();client.close();}
});
