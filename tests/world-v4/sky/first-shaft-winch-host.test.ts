import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createFirstShaftWinchInput} from '../../../src/client/engine/player/first-shaft-winch-input';
import {createUndergroundMotionBridge} from '../../../src/client/engine/network/underground-motion-bridge';
import {FormalPresenceClient,type WebSocketLike} from '../../../src/client/engine/network/formal-presence';
import {firstShaftWinchAnchors,winchAnchorId} from '../../../src/client/engine/world/first-shaft-winch-intake';
import type {WinchOffer} from '../../../src/client/engine/network/underground-winch-wire';
const foot={east:-121.0879,north:181.7391,height:-24.2227,yaw:0};
const offer={sourceFoot:foot,handle:{east:foot.east,north:foot.north,height:foot.height},revision:0,busy:false,turns:0};
const packet=(version:number,winch:unknown=offer,revision=1)=>({domainId:'west',domainRevision:revision,version,protectedMotion:{locked:false,arrival:null},firstShaft:{coverOpen:false,winch}});
test('held input sends one original sample per 100ms, no frame catchup, no automatic rearm',()=>{
 let now=0,current:WinchOffer|undefined=offer,samples=0,releases=0;
 const input=createFirstShaftWinchInput({offer:()=>current,send:()=>{samples++;return true},release:()=>{releases++;return true},now:()=>now});
 assert(input.begin());assert.equal(samples,1);
 for(let i=1;i<=9;i++){now=i*10;assert(input.update());}
 assert.equal(samples,1);now=100;input.update();assert.equal(samples,2);
 now=900;input.update();assert.equal(samples,3);
 current={...offer,busy:true};assert(!input.update());assert.equal(releases,1);
 current=offer;now+=100;assert(!input.update());assert.equal(samples,3);
 assert(input.begin());input.stop();input.stop();assert.equal(releases,2);
 assert(input.begin());current={...offer,revision:1};assert(!input.update());assert.equal(releases,3);
});
test('snapshot scope, stale revision, progress, release and shared original sequence',()=>{
 let now=0;const b=createUndergroundMotionBridge(()=>true,()=>now),wires:any[]=[];
 const send=(s:string)=>{wires.push(JSON.parse(s));return true};
 b.join('west',1,true,true);assert(!b.winchOffer());assert(!b.receive(packet(1,offer,0)).accepted);
 b.receive(packet(1));assert.deepEqual(b.winchOffer(),offer);
 assert(b.holdWinch(offer,send));assert.equal(wires[0].sequence,1);assert.equal(wires[0].intent.operation,'crank');
 b.receive(packet(2,{...offer,turns:.5}));assert.equal(b.winchOffer()?.turns,.5);
 assert(b.holdWinch(offer,send));assert.equal(wires[1].sequence,2);
 now=5001;assert(!b.winchOffer());assert(!b.holdWinch(offer,send));assert(b.releaseWinch(send));
 assert.equal(wires[2].sequence,3);assert.equal(wires[2].intent.operation,'release');assert(!b.releaseWinch(send));
 b.receive(packet(3,{...offer,busy:true}));assert(!b.holdWinch(offer,send));
 b.receive(packet(4,{...offer,turns:3.1}));assert(!b.winchOffer());
 b.join('underground/mine',2,true);b.receive({...packet(1,offer,2),domainId:'underground/mine'});assert(!b.winchOffer());
});
test('only initial admitted west visual/S pins can identify the handle',()=>{
 const a={assetId:'winch',kind:'dynamic-interactive',revision:'v1',visual:{lods:[{level:0,uri:'winch.glb',sha256:'a'.repeat(64)}],materialFamily:'iron'},collision:{uri:'winch.json',supportRequired:false,sha256:'b'.repeat(64)},anchors:[{id:winchAnchorId,position:[1,2,3]}]};
 const chunk={chunkId:'west1',domainId:'west',bounds:{min:[0,0,0],max:[4,4,4]},instances:[{instanceId:'real-winch',assetId:a.assetId,domainId:'west',chunkId:'west1',transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}],assets:[a]};
 const reg={schemaVersion:1,domainId:'world',chunks:[chunk]} as any;
 assert.deepEqual(firstShaftWinchAnchors(reg),[{chunkId:'west1',instanceId:'real-winch',position:[1,2,3]}]);
 assert.deepEqual(firstShaftWinchAnchors({...reg,chunks:[{...chunk,domainId:'town'}]}),[]);
 assert.deepEqual(firstShaftWinchAnchors({...reg,chunks:[{...chunk,assets:[{...a,collision:{...a.collision,sha256:undefined}}]}]}),[]);
});
class Socket implements WebSocketLike {
 readyState=1;bufferedAmount=0;binaryType='arraybuffer';sent:(string|ArrayBuffer|Uint8Array)[]=[];
 onmessage:WebSocketLike['onmessage']=null;onopen:WebSocketLike['onopen']=null;onclose:WebSocketLike['onclose']=null;onerror:WebSocketLike['onerror']=null;
 send(data:string|ArrayBuffer|Uint8Array){this.sent.push(data)}
 close(){this.readyState=3;this.onclose?.()}
 deliver(m:unknown){this.onmessage?.({data:JSON.stringify(m)})}
}
test('FormalPresence gates winch on host admission and releases the original intent',async()=>{
 const ws=new Socket();let allowed=false,now=0;
 const client=new FormalPresenceClient({name:'winch',origin:'http://127.0.0.1:8090',socketFactory:()=>{queueMicrotask(()=>ws.onopen?.());return ws},
 fetchImpl:async input=>new Response(null,{status:String(input).endsWith('/presence/guest')?204:404}),now:()=>now,visibility:()=> 'visible',
 knownDomains:new Set(['west','underground/mine']),allowFirstShaftWinch:()=>allowed});
 try{
  client.connect();await new Promise(r=>setTimeout(r,0));
  ws.deliver({type:'join',self:true,id:8,name:'winch',persistentGuest:true,clientLedGuestMotion:true,worldDomain:'west',worldRevision:1,restoredWorldFoot:foot,undergroundMotionSupported:true});
  ws.deliver({type:'event',kind:'underground-runtime',state:packet(1)});
  client.sample(true,foot.east,foot.north,foot.height,foot.yaw);
  const n=ws.sent.length;assert(!client.holdFirstShaftWinch(offer));assert.equal(ws.sent.length,n);
  allowed=true;assert(client.holdFirstShaftWinch(offer));assert(ws.sent.slice(n,-1).some(x=>typeof x!=='string'));
  assert.deepEqual(JSON.parse(ws.sent.at(-1) as string).intent,{action:'first-shaft',operation:'crank',expectedRevision:0});
  assert(client.releaseFirstShaftWinch());assert.equal(JSON.parse(ws.sent.at(-1) as string).intent.operation,'release');
  assert(!client.releaseFirstShaftWinch());
 }finally{client.close()}
});

test('held heartbeat is independent of renders and cannot catch up or survive lost eligibility',()=>{
 let t=0,send=0,releases=0,cb:(()=>void)|undefined;let cur:WinchOffer|undefined=offer;
 const input=createFirstShaftWinchInput({offer:()=>cur,send:()=>{send++;return true},release:()=>{releases++;return true},now:()=>t,
  schedule:f=>{cb=f;return ()=>{cb=undefined;}}});
 assert(input.begin());assert.equal(send,1);
 t=100;cb!();assert.equal(send,2);t=1200;cb!();assert.equal(send,3);cur=undefined;t=1300;cb!();
 assert.equal(releases,1);assert.equal(cb,undefined);assert(!input.active());
});
