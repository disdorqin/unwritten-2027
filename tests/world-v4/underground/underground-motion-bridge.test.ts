import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createUndergroundMotionBridge} from '../../../src/client/engine/network/underground-motion-bridge';
import {sameProtectedArrival} from '../../../src/client/engine/network/legacy-transport-bridge';
import {FormalPresenceClient,type WebSocketLike} from '../../../src/client/engine/network/formal-presence';
import {r30InterlayerLiftSite} from '../../../tools/voxel-tavern/town-blockout/town-c-r30-interlayer-lift';

const {upper,lower}=r30InterlayerLiftSite;
const foot={...lower.foot,yaw:0};
const arrival={kind:'lift',tripId:4,targetDomain:lower.domainId,foot};
const packet=(version:number,locked:boolean,a:unknown=null,revision=2)=>({domainId:upper.domainId,domainRevision:revision,version,protectedMotion:{locked,arrival:a}});
test('underground motion ownership rejects stale, malformed and cross-domain previews; loss never releases walking',()=>{
 let now=1000;
 const b=createUndergroundMotionBridge(()=>true,()=>now);
 b.join(upper.domainId,2,true);assert(b.locked());
 assert(!b.receive(packet(1,false,null,1)).accepted);assert(b.locked());
 assert(b.receive(packet(1,false)).accepted);assert(!b.locked());
 assert(b.receive(packet(2,true)).accepted);assert(b.locked());
 assert(!b.receive(packet(3,false,arrival)).accepted);
 assert(!b.receive(packet(3,true,{...arrival,targetDomain:'west'})).accepted);
 assert(!b.receive(packet(3,true,{...arrival,foot:{...foot,east:NaN}})).accepted);
 assert(b.receive(packet(3,true,arrival)).accepted);
 const a=b.arrival()!;assert.equal(a.receipt?.tripId,4);
 assert(!sameProtectedArrival(a,{...a,receipt:{kind:'lift',tripId:5}}));
 assert(!b.receive(packet(2,false)).accepted);
 now+=5001;assert(!b.arrival());assert(b.locked());
 b.disconnect();assert(b.locked());assert(!b.receive(packet(4,false)).accepted);
 b.join(upper.domainId,2,true);assert(b.locked());
 assert(b.receive(packet(1,true,arrival)).accepted);
 assert(b.receive(packet(2,false)).recover);assert(b.locked());assert(!b.arrival());
 b.join(lower.domainId,3,true);assert(b.locked());
 assert(b.receive({...packet(1,false,null,3),domainId:lower.domainId}).accepted);assert(!b.locked());
});
test('an authenticated wake accepts only a locked, registered town return—not a mine reconnect or arbitrary warp',()=>{
 const b=createUndergroundMotionBridge((d,f)=>d==='town'&&f.east===223&&f.north===180&&f.height===12,()=>1000);
 b.join(upper.domainId,2,true);
 const snapshot=(version:number,layer:string,locked:boolean,ticket:number)=>
   ({...packet(version,locked),survival:{spawn:{ticket,kind:'wake',point:{layer,east:223,north:180,height:12}}}});
 assert(b.receive(snapshot(1,'town',false,1)).accepted);assert(!b.arrival());
 assert(b.receive(snapshot(2,upper.domainId,true,1)).accepted);assert(!b.arrival());
 assert(b.receive(snapshot(3,'town',true,0)).accepted);assert(!b.arrival());
 assert(b.receive(snapshot(4,'town',true,2)).accepted);
 assert.deepEqual(b.arrival(),{sourceDomain:upper.domainId,sourceRevision:2,targetDomain:'town',
  receipt:{kind:'wake',tripId:2},foot:{east:223,north:180,height:12,yaw:0}});
 assert(b.locked(),'the wake offer does not itself move or unlock the guest');
});
class Socket implements WebSocketLike {
 readyState=1;bufferedAmount=0;binaryType='arraybuffer';sent:(string|ArrayBuffer|Uint8Array)[]=[];
 onmessage:WebSocketLike['onmessage']=null;onopen:WebSocketLike['onopen']=null;onclose:WebSocketLike['onclose']=null;onerror:WebSocketLike['onerror']=null;
 send(data:string|ArrayBuffer|Uint8Array){this.sent.push(data)}
 close(){this.readyState=3;this.onclose?.()}
 deliver(m:unknown){this.onmessage?.({data:JSON.stringify(m)})}
}
test('sole FormalPresence host stages receipt-bound underground landing before original router commit',async()=>{
 const ws=new Socket();let admitted=false,accepted=0;
 const client=new FormalPresenceClient({name:'D underground',origin:'http://127.0.0.1:8090',
  socketFactory:()=>{queueMicrotask(()=>ws.onopen?.());return ws},
  fetchImpl:async input=>new Response(null,{status:String(input).endsWith('/presence/guest')?204:404}),
  now:()=>1000,visibility:()=> 'visible',knownDomains:new Set([upper.domainId,lower.domainId]),
  allowProtectedArrival:()=>admitted,onWorldDomainTransferAccepted:()=>{accepted++;}});
 try{
  client.connect();await new Promise(r=>setTimeout(r,0));
  ws.deliver({type:'join',self:true,id:8,name:'D',persistentGuest:true,clientLedGuestMotion:true,worldDomain:upper.domainId,worldRevision:2,restoredWorldFoot:{...upper.foot,yaw:0},undergroundMotionSupported:true});
  assert(client.legacyTransportLocked);
  const deliver=(state:unknown)=>ws.deliver({type:'event',kind:'underground-runtime',state});
  deliver(packet(1,true));assert(client.legacyTransportLocked);
  deliver(packet(2,true,arrival));const a=client.protectedArrival!;assert.equal(a.receipt?.tripId,4);
  assert.equal((await client.requestWorldDomainTransfer(lower.domainId)).kind,'rejected');
  assert.equal((await client.requestProtectedArrival(a)).kind,'rejected');
  admitted=true;
  assert.equal((await client.requestProtectedArrival({...a,receipt:{kind:'lift',tripId:5}})).kind,'rejected');
  client.sample(true,upper.foot.east,upper.foot.north,upper.foot.height,0);client.update(.2);
  assert(!ws.sent.some(x=>typeof x!=='string'));
  const p=client.requestProtectedArrival(a),wire=JSON.parse(ws.sent.at(-1) as string);
  assert.deepEqual(Object.keys(wire).sort(),['kind','requestId','targetDomain','type']);
  assert.equal(wire.targetDomain,lower.domainId);assert.equal(client.currentDomain,upper.domainId);
  ws.deliver({type:'world-domain-transfer-result',kind:'accepted',requestId:wire.requestId,domain:lower.domainId,revision:3,landing:foot});
  assert.equal((await p).kind,'accepted');assert.equal(accepted,1);
  assert.equal(client.currentDomain,lower.domainId);assert(client.legacyTransportLocked);
  deliver({...packet(1,false,null,3),domainId:lower.domainId});assert(!client.legacyTransportLocked);
 }finally{client.close()}
});
