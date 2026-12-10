import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLegacyTransportBridge, type ProtectedArrival } from '../../../src/client/engine/network/legacy-transport-bridge';
import { requestPreparedProtectedArrival } from '../../../src/client/engine/world/domain-portal-transfer';
import { DomainTransitionWorksets } from '../../../src/client/engine/world/domain-transition-worksets';
import { FormalPresenceClient, type WebSocketLike } from '../../../src/client/engine/network/formal-presence';
import { createAircraftFlight } from '../../../src/shared/aircraft-flight';
import { createFlightThrust } from '../../../src/shared/flight-thrust';
import { createSnowWingFlight } from '../../../src/shared/snow-wing';
const sky={east:-14,north:-62.7,height:750};
const car={east:256,north:256,height:0,yaw:0};
const elevator=(version:number,revision:number,occupied=false,exit=false)=>({
 domainId:'weiyang-hub',domainRevision:revision,version,
 frame:occupied?{deck:'middle',target:'lower',elapsed:1,occupied:true}:{deck:exit?'lower':'middle',elapsed:0,occupied:false},
 complete:!occupied,actionReady:true,
 ...(occupied?{passengerFoot:{...car,height:-1}}:exit?{exitFoot:{...car,height:-6},acceptedFoot:{...car,height:-6}}:{acceptedFoot:car})
});
const wing=(version:number,revision:number,active:boolean)=>{
 const engine=createSnowWingFlight(()=>undefined);
 assert.equal(engine.launch({...sky,claimed:true,pathClear:true,drop:20,heading:Math.PI,speed:15}),true);
 return {domainId:'sky',domainRevision:revision,version,departure:sky,launchReady:!active,
  record:{domainRevision:revision,revision:active?1:0,inputSequence:0,checkpoint:active?{status:'flying',engine:engine.checkpoint()}:null}};
};
const flight=(version:number,revision:number,active:boolean)=>{
 const engine=createAircraftFlight({contains:()=>true,surfaceAt:(_east,north)=>({height:north>120?320:350,kind:'snow',slopeDegrees:0,obstacleAhead:0}),sweep:()=>undefined,recoveryAt:()=>({east:100,north:100,height:350})},createFlightThrust(600));
 assert.equal(engine.launchEdge(true,{east:100,north:100,height:350},0),true);
 return {domainId:'mountain',domainRevision:revision,version,assembly:null,flight:{revision:1,inputSequence:0,flight:active?engine.snapshot():null},launchReady:!active,awaitingSky:false};
};

test('legacy elevator: original packet validation, closed action gate, accepted owner persists through reconnect, exit recovers once',()=>{
 let time=1000;const sent:string[]=[];
 const t=createLegacyTransportBridge(w=>{sent.push(w);return true},()=>time);
 t.join('weiyang-hub',3);
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(1,2)).accepted,false);
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(1,3)).accepted,true);
 const ride={kind:'weiyang-elevator',intent:{action:'ride',target:'lower'}} as const;
 assert.equal(t.request(ride,false,true),false);assert.equal(t.request(ride,true,false),false);
 assert.equal(t.request(ride,true,true),true);assert(t.locked());
 assert.deepEqual(JSON.parse(sent[0]),{type:'event',kind:'weiyang-elevator-action',domainRevision:3,intent:{action:'ride',target:'lower'}});
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(2,3,true)).accepted,true);
 assert.equal(t.snapshot().owner,'weiyang-elevator');
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(1,3)).accepted,false);
 t.disconnect();assert(t.locked());
 t.join('weiyang-hub',3);assert(t.locked());
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(1,3,true)).accepted,true);
 time+=100;
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(2,3,false,true)).recover,true);
 assert(t.locked());assert.equal(t.receive('weiyang-elevator-runtime',elevator(2,3,false,true)).recover,false);
 t.disconnect();t.join('weiyang-hub',3);
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(1,3,false,true)).recover,false);
 assert.equal(t.locked(),false);
 t.join('town',4);assert.equal(t.snapshot().owner,null);
 assert.equal(t.receive('weiyang-elevator-runtime',elevator(3,3,true)).accepted,false);
});

test('old flight and wing wire: domain/revision/version, closed scope, sequence, release, stale controls and protected exit',()=>{
 let time=1000;const sent:any[]=[];
 const t=createLegacyTransportBridge(w=>{sent.push(JSON.parse(w));return true},()=>time);
 t.join('mountain',1);
 assert.equal(t.receive('flight-runtime',flight(1,1,false)).accepted,true);
 assert.equal(t.request({kind:'flight',intent:{action:'launch'}},false,true),false);
 assert.equal(t.receive('flight-runtime',flight(2,1,true)).accepted,true);
 assert(t.locked());assert.deepEqual(t.controlOwner(),{kind:'flight',domainId:'mountain',revision:1});
 assert.deepEqual(t.streamPoint(),{domainId:'mountain',...flight(2,1,true).flight.flight!.point});
 assert.equal(t.control({pitch:1,turn:0,throttle:'full'},false),false);
 assert.equal(t.control({pitch:1,turn:0,throttle:'full'},true),true);
 assert.equal(sent.at(-1).intent.controls.sequence,1);
 assert.equal(t.control({pitch:1,turn:0,throttle:'full'},true),false);
 time+=201;assert.equal(t.control({pitch:0,turn:-1,throttle:'cruise'},true),true);
 assert.equal(sent.at(-1).intent.controls.sequence,2);
 assert.equal(t.release(),true);assert.equal(sent.at(-1).intent.action,'release');
 time+=3000;assert.equal(t.control({pitch:0,turn:0,throttle:'off'},true),false);assert(t.locked());
 assert.equal(t.controlOwner(),undefined);assert.equal(t.streamPoint(),undefined);
 assert.equal(t.receive('flight-runtime',flight(3,1,false)).recover,true);
 t.join('sky',2);assert.equal(t.receive('sky-wing-runtime',wing(1,1,true)).accepted,false);
 assert.equal(t.receive('sky-wing-runtime',wing(1,2,true)).accepted,true);assert(t.locked());
 assert.equal(t.control({pitch:.2,turn:.3,throttle:'off'},true),true);
 assert.equal(sent.at(-1).kind,'sky-wing-action');assert.equal(sent.at(-1).intent.controls.sequence,1);
 t.join('town',3);assert(!t.locked());assert.equal(t.receive('sky-wing-runtime',wing(2,2,true)).accepted,false);
});

test('cold ownership reconciliation and ambiguous boarding never resume on stale feet',()=>{
 let time=1000;const t=createLegacyTransportBridge(()=>true,()=>time);
 t.join('mountain',4,true);assert(t.locked());assert(t.snapshot().awaitingInitial);assert(t.initialHandshakeOnly());
 assert.equal(t.receive('flight-runtime',flight(1,3,false)).accepted,false);
 assert(t.locked());
 assert(t.receive('flight-runtime',flight(1,4,false)).accepted);assert(!t.locked());assert(!t.initialHandshakeOnly());
 assert(t.request({kind:'flight',intent:{action:'launch'}},true,true));
 assert(t.locked());time+=6001;
 assert(t.locked());assert(t.needsRecovery());
 // Same-domain durable checkpoint restored, no guess at passenger feet.
 t.disconnect();t.join('mountain',4,true);assert(t.locked());assert(!t.needsRecovery());
 assert(t.receive('flight-runtime',flight(1,4,true)).accepted);assert(t.locked());assert(!t.initialHandshakeOnly());
 t.disconnect();t.join('mountain',4,true);assert(t.locked());
 const completion=t.receive('flight-runtime',flight(1,4,false));
 assert(completion.accepted);assert(!completion.recover);assert(!t.locked());
 t.join('town',5,false);assert(!t.locked());
});

const arrived:ProtectedArrival={sourceDomain:'mountain',sourceRevision:4,targetDomain:'sky',foot:{east:-14,north:-37,height:750,yaw:0}};
test('protected target stages once and never sends an intent on missing, stale or failed V/S',async()=>{
 const worksets=new DomainTransitionWorksets();
 let current:ProtectedArrival|undefined=arrived,release=0,requests=0,prepares=0;
 const input={worksets,currentDomain:'mountain',expected:arrived,readCurrent:()=>current,
  prepareTarget:async()=>{prepares++;return true;},releasePreparedTarget:()=>{release++;},
  request:async(domain:string)=>{requests++;return {kind:'rejected' as const,requestId:'test',reason:'locked'};}};
 current=undefined;
 assert.equal((await requestPreparedProtectedArrival(input)).kind,'rejected');assert.equal(prepares,0);
 current=arrived;
 assert.equal((await requestPreparedProtectedArrival({...input,prepareTarget:async()=>false})).kind,'rejected');
 assert.equal(release,1);assert.equal(requests,0);assert.equal(worksets.preparedTarget,undefined);
 assert.equal((await requestPreparedProtectedArrival({...input,prepareTarget:async()=>{current={...arrived,sourceRevision:5};return true;}})).kind,'rejected');
 assert.equal(release,2);assert.equal(requests,0);
 current=arrived;
 assert.equal((await requestPreparedProtectedArrival(input)).kind,'rejected');
 assert.equal(release,3);assert.equal(requests,1);assert.equal(worksets.preparedTarget,undefined);
 const r=await requestPreparedProtectedArrival({...input,request:async domain=>{
  assert.deepEqual([...worksets.activeDomains('mountain')].sort(),['mountain','sky']);
  assert(worksets.accept({sourceDomain:'mountain',sourceFoot:{east:100,north:100,height:350},targetDomain:domain,targetFoot:arrived.foot}));
  return {kind:'accepted',requestId:'test',domain,revision:5,landing:arrived.foot};
 }});
 assert.equal(r.kind,'accepted');assert.equal(release,3);assert(worksets.pending);
 assert(!worksets.completeWhenTargetReady('sky',false));assert(worksets.completeWhenTargetReady('sky',true));
});

class Socket implements WebSocketLike {
 readyState=1;bufferedAmount=0;binaryType='arraybuffer';sent:(string|ArrayBuffer|Uint8Array)[]=[];
 onmessage:WebSocketLike['onmessage']=null;onopen:WebSocketLike['onopen']=null;onclose:WebSocketLike['onclose']=null;onerror:WebSocketLike['onerror']=null;
 send(data:string|ArrayBuffer|Uint8Array){this.sent.push(data)}
 close(){this.readyState=3;this.onclose?.()}
 deliver(m:unknown){this.onmessage?.({data:JSON.stringify(m)})}
}
test('actual FormalPresence client refuses protected walk sends and ordinary portal while elevator owns motion; exit requests durable recovery',async()=>{
 const ws=new Socket(),events:any[]=[];let time=1000;
 const client=new FormalPresenceClient({name:'D transport contract',origin:'http://127.0.0.1:8090',
  socketFactory:()=>{queueMicrotask(()=>ws.onopen?.());return ws},
  fetchImpl:async(input)=>new Response(null,{status:String(input).endsWith('/presence/guest')?204:404}),
  now:()=>time,visibility:()=> 'visible',knownDomains:new Set(['weiyang-hub','sky']),onEvent:m=>events.push(m)});
 try{
  client.connect();await new Promise(r=>setTimeout(r,0));
  ws.deliver({type:'join',self:true,id:7,name:'D',persistentGuest:true,clientLedGuestMotion:true,worldDomain:'weiyang-hub',worldRevision:3,restoredWorldFoot:car,protectedTransportDomains:['weiyang-hub']});
  assert(client.legacyTransportLocked);assert(client.legacyTransportState.awaitingInitial);
  client.sample(true,256,256,0,0);client.update(.2);
  assert(!ws.sent.some(x=>typeof x!=='string'));
  ws.deliver({type:'event',kind:'weiyang-elevator-runtime',state:elevator(1,2)});
  assert(client.legacyTransportState.awaitingInitial);
  ws.deliver({type:'event',kind:'weiyang-elevator-runtime',state:elevator(1,3)});
  assert(!client.legacyTransportLocked);
  client.sample(true,256,256,0,0);client.update(.2);
  assert(ws.sent.some(x=>typeof x!=='string'));
  ws.deliver({type:'event',kind:'weiyang-elevator-runtime',state:elevator(2,3,true)});
  assert(client.legacyTransportLocked);assert.equal(client.legacyTransportState.owner,'weiyang-elevator');
  const n=ws.sent.length;time+=300;client.sample(true,257,256,0,0);client.update(.5);
  assert.equal(ws.sent.length,n);assert.equal((await client.requestWorldDomainTransfer('sky')).kind,'rejected');
  assert.equal(client.requestLegacyTransport({kind:'weiyang-elevator',intent:{action:'exit'}}),false);
  ws.deliver({type:'event',kind:'weiyang-elevator-runtime',state:elevator(3,3,false,true)});
  assert.equal(client.currentStatus,'reconnecting');assert(client.legacyTransportLocked);assert.equal(events.length,0);
 }finally{client.close()}
});

test('actual FormalPresence protected landing uses existing transfer wire without walk sample or camera teleport',async()=>{
 const ws=new Socket();let time=1000,admitted=false,accepted=0;
 const client=new FormalPresenceClient({name:'D flight arrival',origin:'http://127.0.0.1:8090',
  socketFactory:()=>{queueMicrotask(()=>ws.onopen?.());return ws},
  fetchImpl:async input=>new Response(null,{status:String(input).endsWith('/presence/guest')?204:404}),
  now:()=>time,visibility:()=> 'visible',knownDomains:new Set(['mountain','sky']),
  allowProtectedArrival:()=>admitted,onWorldDomainTransferAccepted:()=>{accepted++;}});
 try{
  client.connect();await new Promise(r=>setTimeout(r,0));
  ws.deliver({type:'join',self:true,id:8,name:'D',persistentGuest:true,clientLedGuestMotion:true,worldDomain:'mountain',worldRevision:4,
    restoredWorldFoot:{east:310,north:662,height:347,yaw:0},protectedTransportDomains:['mountain']});
  const f=flight(1,4,true);
  ws.deliver({type:'event',kind:'flight-runtime',state:f});
  assert(client.legacyTransportLocked);
  assert.equal(client.protectedArrival,undefined);
  assert.deepEqual(client.legacyTransportPresentation,{...f.flight.flight!.point,yaw:f.flight.flight!.heading,pitch:0,grounded:false});
  assert.equal((await client.requestProtectedArrival(arrived)).kind,'rejected');
  const landed={...f,version:2,awaitingSky:true,flight:{...f.flight,flight:{...f.flight.flight!,point:{east:-14,north:-37,height:750},heading:0,phase:'landed',touchdown:'roof',recovery:null}}};
  ws.deliver({type:'event',kind:'flight-runtime',state:landed});
  assert.deepEqual(client.protectedArrival,arrived);assert.equal(client.currentDomain,'mountain');
  assert.equal(client.legacyTransportControlOwner,undefined);assert.deepEqual(client.legacyTransportStreamPoint,{domainId:'mountain',east:-14,north:-37,height:750});
  assert.equal((await client.requestWorldDomainTransfer('sky')).kind,'rejected');
  assert.equal((await client.requestProtectedArrival(arrived)).kind,'rejected');
  admitted=true;
  assert.equal((await client.requestProtectedArrival({...arrived,sourceRevision:3})).kind,'rejected');
  const p=client.requestProtectedArrival(arrived),wire=JSON.parse(ws.sent.at(-1) as string);
  assert.deepEqual(Object.keys(wire).sort(),['kind','requestId','targetDomain','type']);
  assert.equal(wire.kind,'world-domain-transfer');assert.equal(wire.targetDomain,'sky');
  assert(!ws.sent.some(x=>typeof x!=='string'));assert.equal(client.currentDomain,'mountain');
  ws.deliver({type:'world-domain-transfer-result',kind:'accepted',requestId:wire.requestId,domain:'sky',revision:5,landing:arrived.foot});
  assert.equal((await p).kind,'accepted');assert.equal(accepted,1);assert.equal(client.currentDomain,'sky');
  assert.equal(client.domainRevisionValue,5);assert.equal(client.legacyTransportPresentation,undefined);
  assert.equal(client.legacyTransportLocked,false);
 }finally{client.close()}
});
