import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createUndergroundMotionBridge} from '../../../src/client/engine/network/underground-motion-bridge';
import {FormalPresenceClient,type WebSocketLike} from '../../../src/client/engine/network/formal-presence';
import {r30InterlayerLiftSite} from '../../../tools/voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
const {upper,lower}=r30InterlayerLiftSite;
const offer={kind:'lift',mode:'board',targetDomain:lower.domainId,foot:{...lower.foot,yaw:0},sourceFoot:{...upper.foot,yaw:0}} as const;
const packet=(version:number,locked:boolean,departures:unknown[]=[],departureAck?:unknown)=>({domainId:upper.domainId,domainRevision:2,version,protectedMotion:{locked,arrival:null},departures,departureAck});
const ack=(sequence:number,accepted:boolean,domainRevision=2)=>({sequence,accepted,domainRevision});
test('old departure wire keeps pending movement locked until exact ack, never interprets a call as a ride',()=>{
 let now=1000;const b=createUndergroundMotionBridge(()=>true,()=>now),sent:string[]=[];
 b.join(upper.domainId,2,true,true);assert(b.locked());
 b.receive(packet(1,false,[offer]));assert.equal(b.departures().length,1);
 assert(!b.request({...offer,mode:'call'},()=>true));
 assert(b.request(offer,w=>{sent.push(w);return true}));assert(b.locked());
 assert.deepEqual(JSON.parse(sent[0]),{type:'event',kind:'underground-action',domainRevision:2,sequence:1,intent:{action:'lift',operation:'depart',targetDomain:lower.domainId},expectedDeparture:offer});
 b.receive(packet(2,false,[offer]));assert(b.locked());
 b.receive(packet(3,false,[offer],ack(1,false,1)));assert(b.locked());
 b.receive(packet(4,false,[offer],ack(1,false)));assert(!b.locked());
 const call={...offer,mode:'call'} as const;
 b.receive(packet(5,false,[call]));assert(b.request(call,()=>true));
 b.receive(packet(6,false,[],ack(2,true)));assert(!b.locked());
 b.receive(packet(7,false,[offer]));assert(b.request(offer,()=>true));
 now+=6001;assert(b.needsRecovery());assert(b.locked());assert(!b.arrival());
 b.disconnect();b.join(upper.domainId,2,true,true);b.receive(packet(1,false,[offer]));
 assert(b.request(offer,()=>true));assert(b.receive(packet(2,false,[],ack(1,true))).recover);assert(b.locked());
 b.disconnect();b.join(upper.domainId,2,true,true);
 b.receive(packet(1,false,[offer,{...offer,mode:'call'}]));assert.equal(b.departures().length,0);
});
class Socket implements WebSocketLike {
 readyState=1;bufferedAmount=0;binaryType='arraybuffer';sent:(string|ArrayBuffer|Uint8Array)[]=[];
 onmessage:WebSocketLike['onmessage']=null;onopen:WebSocketLike['onopen']=null;onclose:WebSocketLike['onclose']=null;onerror:WebSocketLike['onerror']=null;
 send(data:string|ArrayBuffer|Uint8Array){this.sent.push(data)}
 close(){this.readyState=3;this.onclose?.()}
 deliver(m:unknown){this.onmessage?.({data:JSON.stringify(m)})}
}
test('FormalPresence refuses departure without host target V/S gate and refreshes original 12B source before departure',async()=>{
 const ws=new Socket();let admitted=false,now=1000;
 const client=new FormalPresenceClient({name:'D departure',origin:'http://127.0.0.1:8090',socketFactory:()=>{queueMicrotask(()=>ws.onopen?.());return ws},
 fetchImpl:async input=>new Response(null,{status:String(input).endsWith('/presence/guest')?204:404}),now:()=>now,visibility:()=> 'visible',
 knownDomains:new Set([upper.domainId,lower.domainId]),allowUndergroundDeparture:()=>admitted});
 try{
  client.connect();await new Promise(r=>setTimeout(r,0));
  ws.deliver({type:'join',self:true,id:8,name:'D',persistentGuest:true,clientLedGuestMotion:true,worldDomain:upper.domainId,worldRevision:2,restoredWorldFoot:offer.sourceFoot,undergroundMotionSupported:true});
  const deliver=(state:unknown)=>ws.deliver({type:'event',kind:'underground-runtime',state});
  deliver(packet(1,false,[offer]));client.sample(true,offer.sourceFoot.east,offer.sourceFoot.north,offer.sourceFoot.height,0);
  const n=ws.sent.length;assert(!client.requestUndergroundDeparture(offer));assert.equal(ws.sent.length,n);
  admitted=true;assert(client.requestUndergroundDeparture(offer));assert(client.legacyTransportLocked);
  assert(ws.sent.slice(n,-1).some(x=>typeof x!=='string'));
  assert.equal(JSON.parse(ws.sent.at(-1) as string).kind,'underground-action');
  const after=ws.sent.length;client.sample(true,offer.sourceFoot.east+1,offer.sourceFoot.north,offer.sourceFoot.height,0);client.update(.5);
  assert.equal(ws.sent.length,after);assert(!client.requestUndergroundDeparture(offer));
  deliver(packet(2,true,[],ack(1,true)));assert(client.legacyTransportLocked);assert.equal(client.undergroundDepartureOffers.length,0);
 }finally{client.close()}
});
