import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD07ServiceRoute,d07ServiceRouteFloor,d07ServiceRouteBodyBlocked} from '../../src/shared/world-v4/space/d07-service-route-support';
import {createD07ServiceAirlock,readD07ServiceIntent,type ServiceGate} from '../../src/presence/d07-service-airlock-candidate';
const read=async(p:string)=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
test('exact source service route: west, inner, outer pressure pairs close in order before same-guest dock receipt',async()=>{
 const v=await readVerifiedD07ServiceRoute(read);let now=0,north=319,proof=true;
 const c=(n=north,id='a',rev=7)=>({principal:id,domain:'weiyang-hub',revision:rev,grounded:true,acceptedAt:now,foot:{east:256,north:n,height:-6}});
 const valves:{[K in ServiceGate]:{south:number;north:number}}={west:{south:319,north:320.8},inner:{south:408.7,north:414.29},outer:{south:414.29,north:422}};
 let r:ReturnType<typeof createD07ServiceAirlock>;
 const supports=(n:number)=>typeof d07ServiceRouteFloor(v,256,n,-6,.03,.28)==='number'&&!d07ServiceRouteBodyBlocked(v,r.step,{east:256,north:n,height:-6,radius:.28,bodyHeight:1.8});
 r=createD07ServiceAirlock(v,{mounted:()=>true,now:()=>now,current:x=>x.principal==='a'&&x.foot.north===north,bodies:()=>[{...c().foot,radius:.28,bodyHeight:1.8}],
  sealedCanonical:(id,rev)=>proof&&id==='a'?{principal:id,domainRevision:rev,sealedRevision:80}:undefined,returnAllowed:()=>true,
  atGate:(x,g,s)=>Math.abs(x.foot.north-valves[g][s])<.08,
  balance:(x,g,t)=>({principal:x.principal,domainRevision:x.revision,gate:g,at:t}),pressureValid:()=>true,
  acceptedSweep:(a,b)=>supports(a.foot.north)&&supports(b.foot.north)});
 const action=(action:string,gate:ServiceGate)=>r.action(c(),{action,gate,expectedRevision:r.snapshot().revision});
 assert(!readD07ServiceIntent({action:'open',gate:'west',expectedRevision:0,pressure:true}));
 assert(!action('balance','inner'));proof=false;assert(!action('balance','west'));proof=true;
 const walk=(to:number)=>{for(let iteration=0;Math.abs(to-north)>1e-6&&iteration<1000;iteration++){
  const prev=c();now+=100;const d=to-north;north=Math.abs(d)<=.2000001?to:north+Math.sign(d)*.2;assert(supports(north),'unverified physical foot '+north);r.observeAccepted(prev,c());
 }};
 const drive=(gate:ServiceGate)=>{
  assert(action('balance',gate));assert(action('open',gate));
  for(let i=0;i<40;i++){now+=100;assert(r.tick(c()));assert(!r.tick(c()));}
  assert.equal(r.snapshot().phase,'open');assert(!r.sealedPortReceipt(c()));
  assert(!action('balance',gate==='inner'?'outer':'inner'),'no simultaneous pair');
  walk(valves[gate].north);assert(action('close',gate));for(let i=0;i<40;i++){now+=100;assert(r.tick(c()));}
  assert.equal(r.snapshot().phase,'sealed');assert(Object.values(r.snapshot().steps).every(x=>x===0));
 };
 drive('west');assert(!r.sealedPortReceipt(c()));walk(408.7);drive('inner');assert(!r.sealedPortReceipt(c()));
 walk(414.29);drive('outer');assert(r.sealedPortReceipt(c()));assert(!r.sealedPortReceipt(c(north,'b')));assert(!r.sealedPortReceipt(c(north,'a',8)));
 proof=false;assert(!r.sealedPortReceipt(c()));
});