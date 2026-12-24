import assert from 'node:assert/strict';
import {test} from 'node:test';
import {WebSocket} from 'ws';
import {Application,Entity,NullGraphicsDevice} from 'playcanvas';
import {createPresenceServer} from '../../src/presence/server';
import {candidateMotionCapability} from '../../src/presence/candidate-motion-wire';
import {townCeremonyMidnight} from '../../src/presence/ceremony-arrival';
import {classifyFreeWallSite,wallCellOf} from '../../src/presence/snowfight';
import {encodeWallPlace,encodeWallSet,encodeWallClear} from '../../src/presence/snowfight-events';
import {FormalPresenceClient,type WebSocketLike} from '../../src/client/engine/network/formal-presence';
import {createOriginalSnowWallBridge} from '../../src/client/engine/network/original-snow-wall-bridge';
import {createOriginalSnowWallArt} from '../../src/client/engine/world/original-snow-wall-art';
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function until(fn:()=>boolean,detail?:()=>unknown){
 for(let i=0;i<120;i++){if(fn())return;await pause(25);}assert(fn(),'expected real Presence wall event '+JSON.stringify(detail?.()));
}
const wire=(x:Uint8Array)=>Uint8Array.from(x).buffer;
const block={gx:448,gy:360,layer:0,hp:3,ownerId:8,team:2 as const,placedAt:0,touchedAt:0};
test('wall events are framed, atomic, bounded and do not grant local S',()=>{
 const bridge=createOriginalSnowWallBridge();
 assert(!bridge.receive(wire(encodeWallSet(block))));
 bridge.join(true);
 const full=wire(encodeWallSet(block));assert(bridge.receive(full));
 assert.equal(bridge.read().length,1);
 const before=bridge.read();assert(bridge.receive(full));assert.equal(bridge.read(),before);
 const malformed=new Uint8Array(full.byteLength+1);malformed.set(new Uint8Array(full));
 assert(!bridge.receive(malformed.buffer));assert.equal(bridge.read(),before);
 const clear=encodeWallClear([block])[0]!;assert(bridge.receive(wire(clear)));assert.equal(bridge.read().length,0);
 const rows=Array.from({length:20},(_,i)=>encodeWallSet({...block,gx:i}));
 for(let row=0;row<21;row++){
  const packed=Buffer.concat(rows.map((e,i)=>row===0?e:encodeWallSet({...block,gx:i,gy:row})));
  assert(bridge.receive(wire(packed)));
 }
 assert.equal(bridge.read().length,400);
 bridge.disconnect();assert.equal(bridge.read().length,0);
});

test('ordinary old snow walls arrive from real WS and POLL: late history, damage/height-aware one-batch art, ceremony clearance', {timeout:20_000},async()=>{
 let epoch=townCeremonyMidnight-60_000;
 const server=await createPresenceServer({host:'127.0.0.1',port:0,candidateMotion:true,wallNow:()=>epoch,connectionLog(){}});
 const origin='http://127.0.0.1:'+server.address().port,request=(input:RequestInfo|URL,init?:RequestInit)=>fetch(typeof input==='string'?new URL(input,origin):input,init);
 const canvas={id:'formal-original-snowwalls-test',width:32,height:32,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:32,height:32,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),art=createOriginalSnowWallArt(app);
 const sockets:WebSocket[]=[];let negotiated=false;
 const make=(name:string,poll=false)=>new FormalPresenceClient({name,origin,fetchImpl:request,visibility:()=> 'visible',
  socketFactory:url=>{
   if(poll){
    // Simulate an unavailable WS transport; the production client still
    // performs its genuine HTTP join/poll against the same real server.
    const failed:WebSocketLike={readyState:3,bufferedAmount:0,binaryType:'arraybuffer',onopen:null,onclose:null,onerror:null,onmessage:null,send(){},close(){}};
    queueMicrotask(()=>failed.onclose?.());return failed;
   }
   const s=new WebSocket(url);sockets.push(s);
   if(name==='四代访客')s.on('message',(data,binary)=>{if(!binary){const m=JSON.parse(String(data));if(m.type==='join'&&m.self)negotiated=m.candidateMotion===candidateMotionCapability;}});
   return s as unknown as WebSocketLike;
  },
  candidateMotion:true});
 const old=make('旧版筑墙客'),next=make('四代访客'),poll=make('四代轮询访客',true);
 try{
  const east=224.25,north=180.25,ground=12;
  assert.equal(classifyFreeWallSite(east,north),undefined);
  old.connect();await until(()=>old.currentStatus==='connected');
  old.sample(true,east-1.5,north,ground,0);old.update(.1);
  const gx=wallCellOf(east),gy=wallCellOf(north);
  assert(old.sendEvent(encodeWallPlace(gx,gy)));
  await until(()=>old.originalSnowWallBlocks?.length===1);
  next.connect();poll.connect();
  await until(()=>next.currentStatus==='connected'&&poll.transportKind==='poll'&&next.originalSnowWallBlocks?.length===1&&poll.originalSnowWallBlocks?.length===1,()=>[next.currentStatus,poll.currentStatus,next.originalSnowWallBlocks?.length,poll.originalSnowWallBlocks?.length,server.stats()]);
  assert(old.sendEvent(encodeWallPlace(gx,gy)));
  await until(()=>next.originalSnowWallBlocks?.length===2&&poll.originalSnowWallBlocks?.length===2);
  art.update(next.originalSnowWallBlocks,()=>undefined);assert.equal(app.root.findByName('original-snowfight-walls'),null);
  art.update(next.originalSnowWallBlocks,()=>ground);
  const root=app.root.findByName('original-snowfight-walls');
  assert(root instanceof Entity);assert.equal(root.render?.meshInstances.length,1);
  const mesh=root.render!.meshInstances[0]!.mesh;assert(mesh);const buffer=mesh.vertexBuffer;
  art.update(next.originalSnowWallBlocks,()=>ground);assert.equal(mesh.vertexBuffer,buffer);
  assert.equal(mesh.aabb.getMin().y,ground);assert.equal(mesh.aabb.getMax().y,ground+1);
  const projection=createOriginalSnowWallBridge();projection.join(true);projection.receive(wire(encodeWallSet({...block,hp:1})));
  art.update(projection.read(),()=>ground);assert(Math.abs(mesh.aabb.halfExtents.y-.23)<.00001);
  art.update(undefined,()=>ground);assert(!root.enabled);
  epoch=townCeremonyMidnight-9000;
  const arrival=make('跨年到场访客');
  try{arrival.connect();await until(()=>arrival.currentStatus==='connected');}finally{arrival.close();}
  await until(()=>next.originalSnowWallBlocks?.length===0&&poll.originalSnowWallBlocks?.length===0);
  art.update(next.originalSnowWallBlocks,()=>ground);assert.equal(app.root.findByName('original-snowfight-walls'),null);
  assert.equal(poll.transportKind,'poll');assert(negotiated);
 }finally{old.close();next.close();poll.close();for(const s of sockets)s.terminate();art.dispose();app.destroy();await server.close();}
});
