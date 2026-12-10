/** Exact original ring radius and three turns; fixture support is NOT
 * the physical mirror lake or a real player/browser admission certificate. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createMountedZodiacRuntime} from '../../src/presence/mounted-zodiac-runtime';
import type {StarStoneLocation,ZodiacStarStoneSave} from '../../src/shared/zodiac-star-stones';
const center:StarStoneLocation={layer:'town',east:50,north:207,height:11.2};
const p=(step:number)=>({...center,east:center.east+2.65*Math.sin(Math.PI+step*2*Math.PI/38),north:center.north+2.65*Math.cos(Math.PI+step*2*Math.PI/38)});
const stand=p(0),start=1795850000000;
function fixture(){
 let now=start,saved:ZodiacStarStoneSave|undefined;
 const runtime=createMountedZodiacRuntime({now:()=>now,nightOpen:()=>true,store:{load:()=>saved,save:v=>{saved=structuredClone(v);return undefined}},geometry:{
  ring:{...center,east:60},sites:[{id:'tiger',stand,origin:{...stand,north:205.55},verb:'orbit',steps:3,reach:.65,preparation:{kind:'orbit',center,minRadius:2.5,maxRadius:2.8}}],
  supports:q=>q.layer==='town'&&Math.abs(q.height-center.height)<.12,
  approach:(a,b)=>a.layer===b.layer&&Math.hypot(a.east-b.east,a.north-b.north)<=1.5
 }});
 const contact=(step:number,version=step,available=true)=>({peerId:1,available,down:false,motionVersion:version,context:{principalId:'1'.repeat(32),domainId:'town',domainRevision:0,foot:{...p(step),yaw:0},now}});
 const set=(ms:number)=>{now=start+ms};
 const view=(step:number)=>runtime.snapshot(contact(step)).sites[0]!;
 assert(runtime.action(contact(0),{action:'prepare',id:'tiger',revision:0}));
 return {runtime,contact,set,view};
}
test('crowded 2.5Hz AOI alone misses a legal turn; accepted-foot cadence keeps all three original turns',()=>{
 const sparse=fixture();sparse.set(400);sparse.runtime.observe([sparse.contact(4)]);
 assert.equal(sparse.runtime.hasActiveOrbit(1),false,'400ms aggregate chord must fail original limit');
 const f=fixture();
 for(let i=1;i<=114;i++){
  f.set(i*100);f.runtime.observeOrbitContact(1,f.contact(i));
  assert(f.runtime.hasActiveOrbit(1),'valid step '+i);
  if(i%4===0){
   // Same record is seen again by full AOI 50ms later. No angle or time
   // double count; the next true accepted record still has 100ms.
   f.set(i*100+50);f.runtime.observe([f.contact(i)]);
   assert(f.runtime.hasActiveOrbit(1),'duplicate observation '+i);
  }
  if(i<114)assert(f.view(i).prepared<3);
 }
 assert.equal(f.view(114).prepared,3);
 assert(f.runtime.action(f.contact(114),{action:'pickup',id:'tiger',revision:0}));
 assert.equal(f.runtime.authority.carriedBy(1).length,1);
 assert(!f.runtime.action(f.contact(114),{action:'pickup',id:'tiger',revision:0}));
});
test('same accepted-foot path still rejects fast movement, jumps, absent contact and stale repeated poses',()=>{
 const fast=fixture();fast.set(50);fast.runtime.observeOrbitContact(1,fast.contact(1));assert(!fast.runtime.hasActiveOrbit(1));
 const missing=fixture();missing.set(100);missing.runtime.observeOrbitContact(1,undefined);assert(!missing.runtime.hasActiveOrbit(1));
 const unavailable=fixture();unavailable.set(100);unavailable.runtime.observeOrbitContact(1,unavailable.contact(1,1,false));assert(!unavailable.runtime.hasActiveOrbit(1));
 const jump=fixture();jump.set(100);const c=jump.contact(1);jump.runtime.observeOrbitContact(1,{...c,context:{...c.context,foot:{...c.context.foot,height:12}}});assert(!jump.runtime.hasActiveOrbit(1));
 const stale=fixture();stale.set(3100);stale.runtime.observe([stale.contact(0)]);assert(!stale.runtime.hasActiveOrbit(1));
 const foreign=fixture();foreign.set(100);foreign.runtime.observeOrbitContact(1,{...foreign.contact(1),peerId:2});assert(!foreign.runtime.hasActiveOrbit(1));
});

test('an unchanged certified contact can hold a live orbit between the action and idle deadlines',()=>{
 const f=fixture();f.set(100);f.runtime.observeOrbitContact(1,f.contact(1));
 f.set(2144);const slow={...f.contact(1,1,false),orbitHold:true};
 f.runtime.observe([slow]);
 assert(f.runtime.hasActiveOrbit(1),'2044ms stationary/duplicate observation does not discard an otherwise valid orbit');
 assert.equal(f.view(1).prepared,0,'a stale repeat never adds orbit credit');
 assert(!f.runtime.action(slow,{action:'pickup',id:'tiger',revision:0}),'stale contact cannot trigger an action');
 f.set(2200);f.runtime.observeOrbitContact(1,f.contact(2));
 assert(f.runtime.hasActiveOrbit(1),'new ordinary accepted step resumes the sequence');
 f.set(5201);f.runtime.observe([{...f.contact(2,2,false),orbitHold:true}]);
 assert(!f.runtime.hasActiveOrbit(1),'the original three-second idle deadline still applies');
 const unaccepted=fixture();unaccepted.set(2100);
 unaccepted.runtime.observe([{...unaccepted.contact(1,1,false),orbitHold:true}]);
 assert(!unaccepted.runtime.hasActiveOrbit(1),'a new stale/uncertified version cannot advance or hold');
});
