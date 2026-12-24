import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Ship} from '../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate,d09HatchPose,type D09Ship} from '../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../src/shared/world-v4/space/d07-service-route-support';
import {readVerifiedD07Candidate} from '../../src/shared/world-v4/space/d07-verified-candidate';
import {createD07SourceHost} from '../../src/presence/d07-approach-source-host';
import {composeD07ServiceGeometry} from '../../src/presence/d07-service-mounted-candidate';
import {createMountedD09FleetCandidate} from '../../src/presence/d09-mounted-fleet-candidate';
import {readD09FleetPacket} from '../../src/shared/world-v4/space/d09-fleet-wire';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('isolated fleet selects one true near berth, lazy pin, distinct epoch, actual branch, authorized durable return and safe switch',async()=>{
 const [s,h,a]=await Promise.all([readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read),readVerifiedD07Candidate(read)]);
 const service=composeD07ServiceGeometry(s,createD07SourceHost(a,()=>({left:0,right:0})),()=>0,true);
 type Foot={east:number;north:number;height:number};
 const feet=new Map<string,Foot>([['guest',{east:202,north:422,height:-6}],['other',{east:310,north:422,height:-6}]]);
 const saved=new Map<string,Foot>(feet),yaw=new Map<string,number>(),authorized=new Set<string>(),proof=new Set<string>(),offline=new Set<string>(),stale=new Set<string>();
 let now=0;const loads:D09Ship[]=[],published:(D09Ship|null)[]=[];
 const context=(id:string)=>{const f=feet.get(id);return f&&!offline.has(id)&&!stale.has(id)?{principal:id,revision:7,domain:'weiyang-hub',foot:f,grounded:true,acceptedAt:now}:undefined;};
 const host={mounted:()=>true,released:new Set<D09Ship>(['interceptor','escort','expedition','transport-engineering']),now:()=>now,context,
  acceptedAnchor:(id:string)=>!offline.has(id)&&feet.has(id)?{principal:id,revision:7,domain:'weiyang-hub',foot:feet.get(id)!,grounded:true,acceptedAt:now}:undefined,
  bodies:()=>[...feet].filter(([id])=>!offline.has(id)).map(([,f])=>({...f,radius:.28,bodyHeight:1.8})),yaw:(id:string)=>yaw.get(id)??0,
  sealedCanonical:(id:string,rev:number)=>proof.has(id)?{principal:id,domainRevision:rev,sealedRevision:84}:undefined,
  sealedService:(c:NonNullable<ReturnType<typeof context>>)=>proof.has(c.principal)?{principal:c.principal,domainRevision:c.revision,sealedRevision:252}:undefined,
  durableReturnFoot:(id:string)=>saved.has(id)?{domain:'weiyang-hub',revision:7,foot:saved.get(id)!}:undefined,
  durableRecovery:(id:string)=>stale.has(id)&&authorized.has(id)&&saved.has(id)?{domain:'weiyang-hub',revision:7,foot:saved.get(id)!}:undefined,
  originalDockAllowed:(c:NonNullable<ReturnType<typeof context>>,q:D09Ship)=>authorized.has(c.principal)&&q.length>0,serviceStep:()=>0,
  loadShip:(ship:D09Ship)=>{loads.push(ship);return readVerifiedD09Ship(ship,read);},
  publishSource:(v:Awaited<ReturnType<typeof readVerifiedD09Ship>>|undefined)=>published.push(v?.ship??null)};
 let runtime=createMountedD09FleetCandidate(h,s,service,host);
 const packet=()=>runtime.packet('guest',7)!;
 const intent=(action:'open'|'close')=>({ship:packet().ship,epoch:packet().epoch,action,expectedRevision:packet().gate?.revision});
 const walk=(id:string,east:number,north:number)=>{
  const a=feet.get(id)!,count=Math.max(1,Math.ceil(Math.hypot(east-a.east,north-a.north)/.25));
  for(let i=1;i<=count;i++){
   const f=feet.get(id)!,to={east:a.east+(east-a.east)*i/count,north:a.north+(north-a.north)*i/count,height:f.height};
   const p=runtime.geometry.step(f,to,()=>undefined);assert(p,'actual source move '+JSON.stringify({id,f,to}));
   assert(runtime.permitsStep(id,7,f,p),'same-peer branch guard');feet.set(id,p);now+=100;
  }
 };
 // No source load for a public spine visitor without original permission.
 runtime.tick(['guest']);assert.equal(packet().ship,null);assert.deepEqual(loads,[]);
 walk('guest',238,422);walk('guest',274,422);walk('guest',310,422);walk('guest',202,422);
 assert.equal(runtime.geometry.stand({east:202,north:423,height:-6}),null);
 authorized.add('guest');runtime.tick(['guest']);assert.equal(packet().ship,null);assert.deepEqual(loads,[]);
 proof.add('guest');runtime.tick(['guest']);assert.equal(packet().ship,'interceptor');assert(packet().pending&&!packet().ready);
 authorized.add('other');proof.add('other');runtime.tick(['other']);
 await runtime.settled();assert.equal(packet().ship,'interceptor');assert(packet().ready&&!packet().pending);assert.deepEqual(loads,['interceptor']);assert.deepEqual(published,['interceptor']);
 const epoch=packet().epoch;
 assert(!readD09FleetPacket({...packet(),pending:true}));assert(!readD09FleetPacket({...packet(),gate:{...packet().gate!,ship:'escort'}}));
 walk('guest',202,434.12);
 // A long frame after an already accepted branch foot cannot deadlock the
 // client. Only that identical certified anchor may reaffirm; no move/E.
 stale.add('guest');const anchor=feet.get('guest')!;
 assert(runtime.permitsStep('guest',7,anchor,anchor));
 assert(!runtime.permitsStep('guest',7,anchor,{...anchor,north:anchor.north+.01}));
 assert(!runtime.action('guest',7,intent('open')));stale.delete('guest');
 assert(!runtime.permitsStep('other',7,{east:202,north:422.4,height:-6},{east:202,north:422.6,height:-6}));
 assert(!runtime.action('guest',7,{...intent('open'),epoch:epoch-1}));assert(!runtime.action('guest',7,{...intent('open'),ship:'escort'}));
 assert(runtime.action('guest',7,intent('open')));
 for(let i=0;i<20;i++){now+=100;runtime.tick(['guest','other']);}
 assert.equal(packet().gate?.step,20);walk('guest',202,437.6);walk('guest',202,448.05);walk('guest',202.92,448.05);walk('guest',202.92,448.53);
 saved.set('guest',feet.get('guest')!);
 // Simulate restart only: original proof remains, volatile D07 receipts gone.
 runtime.disconnect('guest');proof.delete('guest');stale.add('guest');runtime=createMountedD09FleetCandidate(h,s,service,host);
 runtime.tick(['guest']);await runtime.settled();assert(packet().ready);assert.equal(packet().ship,'interceptor');
 assert.deepEqual(loads,['interceptor','interceptor']);
 const restored=feet.get('guest')!;
 assert(!runtime.action('guest',7,intent('open')),'stale restored contact cannot actuate');
 assert(runtime.permitsStep('guest',7,restored,restored),'only exact source-supported stationary reaffirmation');
 assert(!runtime.permitsStep('guest',7,restored,{...restored,north:restored.north-.01}),'no movement from stale foot');
 stale.delete('guest'); // actual source-supported stationary certification is now assumed by this isolated host fixture
 walk('guest',202.92,448.05);walk('guest',202,448.05);walk('guest',202,437.6);yaw.set('guest',Math.PI);
 assert(runtime.action('guest',7,intent('open')));
 for(let i=0;i<20;i++){now+=100;runtime.tick(['guest','other']);}
 const plane=d09HatchPose('interceptor',0).leaf.position[1],outside={east:202,north:plane-.13,height:-5.94},inside={east:202,north:plane+.13,height:-5.94};
 assert(runtime.permitsStep('guest',7,inside,outside));assert(!runtime.permitsStep('guest',7,outside,inside));assert(!runtime.permitsStep('other',7,inside,outside));
 walk('guest',202,434.12);yaw.set('guest',0);assert(runtime.action('guest',7,intent('close')));
 for(let i=0;i<20;i++){now+=100;runtime.tick(['guest','other']);}
 assert.equal(packet().gate?.phase,'closed');walk('guest',202,422);walk('guest',203,422);
 // Persisted inside foot prevents unsafe source retirement, even after leave.
 runtime.tick(['other']);assert.equal(packet().ship,'interceptor');
 saved.set('guest',feet.get('guest')!);runtime.tick(['other']);
 assert(packet().pending);assert.equal(packet().ship,'transport-engineering');
 await runtime.settled();assert(packet().ready);assert.equal(packet().ship,'transport-engineering');
 assert.deepEqual(loads,['interceptor','interceptor','transport-engineering']);assert.deepEqual(published,['interceptor','interceptor',null,'transport-engineering']);
 assert(!runtime.action('guest',7,{ship:'interceptor',epoch,action:'open',expectedRevision:0}));
 console.log('D09_FLEET_SOURCE '+JSON.stringify({loads,published,final:packet(),scope:'isolated source host, no actual original orbital admission'}));
});
test('finite accepted-anchor resource lease survives stale pin/mount but grants neither movement nor action, and expires/disconnects/moves',async()=>{
 const [s,h,a,v]=await Promise.all([readVerifiedD07ServiceRoute(read),readVerifiedD09Candidate(read),readVerifiedD07Candidate(read),readVerifiedD09Ship('interceptor',read)]);
 const service=composeD07ServiceGeometry(s,createD07SourceHost(a,()=>({left:0,right:0})),()=>0,true);
 for(const finish of ['expiry','movement','disconnect','pending-away'] as const){
  let now=0,acceptedAt=0,foot={east:202,north:422,height:-6},connected=true;
  const observed=()=>connected?{principal:'owner',domain:'weiyang-hub',revision:7,foot,grounded:true,acceptedAt}:undefined;
  const context=()=>now-acceptedAt<=2000?observed():undefined;
  let done!:(source:typeof v)=>void; // deferred source verification simulates long resource work
  const published:(D09Ship|null)[]=[];
  const load=()=>new Promise<typeof v>(r=>{done=r;});
  const host={mounted:()=>true,released:new Set<D09Ship>(['interceptor']),now:()=>now,context,acceptedAnchor:observed,
   bodies:()=>connected?[{...foot,radius:.28,bodyHeight:1.8}]:[],yaw:()=>0,
   sealedCanonical:(id:string,rev:number)=>({principal:id,domainRevision:rev,sealedRevision:84}),
   sealedService:(c:NonNullable<ReturnType<typeof context>>)=>({principal:c.principal,domainRevision:c.revision,sealedRevision:252}),
   durableReturnFoot:()=>({domain:'weiyang-hub',revision:7,foot}),
   originalDockAllowed:()=>true,serviceStep:()=>0,loadShip:load,
   publishSource:(x:typeof v|undefined)=>published.push(x?.ship??null)};
  const runtime=createMountedD09FleetCandidate(h,s,service,host);
  runtime.tick(['owner']);assert(runtime.packet('owner',7)?.pending);
  await Promise.resolve();
  now=2500;assert(!context());
  if(finish==='pending-away'){foot={east:203,north:422,height:-6};acceptedAt=now;}
  done(v);await runtime.settled();
  if(finish==='pending-away'){assert.equal(runtime.packet('owner',7)?.ready,false);assert.deepEqual(published,[null]);continue;}
  assert(runtime.packet('owner',7)?.ready);
  runtime.tick(['owner']);assert(runtime.packet('owner',7)?.ready,'unchanged accepted stale anchor holds one bounded resource lease');
  assert(!runtime.action('owner',7,{ship:'interceptor',epoch:runtime.packet('owner',7)!.epoch,action:'open',expectedRevision:0}));
  assert(!runtime.permitsStep('owner',7,{...foot,north:422.4},{...foot,north:422.6}),'stale hold is not movement authority');
  if(finish==='expiry'){now=60001;}
  if(finish==='movement'){foot={east:203,north:422,height:-6};acceptedAt=now;}
  if(finish==='disconnect'){runtime.disconnect('owner');connected=false;}
  runtime.tick(['owner']);assert.equal(runtime.packet('owner',7)?.ship,null,finish+' retires immediately');
  assert.deepEqual(published,['interceptor',null]);
 }
});
