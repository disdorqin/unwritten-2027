import assert from 'node:assert/strict';import {originalTourTransport} from '../../../src/client/engine/network/original-tour-transport.ts';
let t=100;const p=originalTourTransport(()=>t,f=>f.height<900),out:string[]=[];
p.join(3,true,false);const offer=(act:string|null,stamp:number)=>p.receive({type:'tour-rail-dock',revision:3,action:act,serverMs:stamp});
const seat={east:5,north:1,height:20,yaw:0},frame=(sequence:number,rideId:string|null,s:any)=>p.receive({type:'tour-rail-runtime',revision:3,sequence,serverMs:400+sequence,rideId,seat:s});
assert(!p.request('board',()=>true));assert(offer('board',100));assert(p.request('board',v=>(out.push(v),true)));assert(p.locked()&&!p.seat());assert(!p.request('board',()=>true));
assert(p.receive({type:'tour-rail-result',revision:3,sequence:1,action:'board',accepted:true}));assert(!p.seat()&&p.locked());assert(!frame(2,'x',seat));assert(!frame(2,'a'.repeat(32),{...seat,height:999}));assert(frame(2,'a'.repeat(32),seat));assert.equal(p.seat()?.height,20);
assert(!frame(1,null,null));assert(offer('exit',101));t+=801;assert(!p.request('exit',()=>true));assert(offer('exit',102));assert(p.request('exit',()=>true));
p.disconnect();assert(p.locked()&&!p.seat());p.join(3,true,true);assert(p.locked()&&!p.seat());assert(frame(1,'a'.repeat(32),seat));assert(frame(2,null,null));assert(!p.locked()&&!p.stream());assert.equal(JSON.parse(out[0]).action,'board');
console.log('mobile/keyboard shared intent: fresh dock only; no camera or foot grant on button/result; ordered server seat, reconnect and clean landing');
