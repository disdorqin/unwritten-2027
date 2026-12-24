import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD07Candidate} from '../../src/shared/world-v4/space/d07-verified-candidate';
import {readVerifiedD07ServiceRoute} from '../../src/shared/world-v4/space/d07-service-route-support';
import {createMountedD07Candidate} from '../../src/presence/d07-mounted-candidate';
import {createMountedD07ServiceCandidate} from '../../src/presence/d07-service-mounted-candidate';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D07 service naturally admitted durable north checkpoint can only rewalk sealed reverse route after restart',async()=>{
 const [a,s]=await Promise.all([readVerifiedD07Candidate(read),readVerifiedD07ServiceRoute(read)]);
 let now=0,north=422,yaw=Math.PI,allowed=false,storedRevision=7;
 const c=(id='a')=>({principal:id,domain:'weiyang-hub',revision:7,foot:{east:256,north,height:-6},grounded:true,acceptedAt:now});
 const host={mounted:()=>true,context:(id:string)=>c(id),now:()=>now,bodies:()=>[{...c().foot,radius:.28,bodyHeight:1.8}]};
 const canonical=createMountedD07Candidate(a,{...host,atValve:()=>false,balance:()=>undefined,pressureStillValid:()=>false,acceptedSweep:()=>false});
 const r=createMountedD07ServiceCandidate(s,canonical,{...host,yaw:()=>yaw,durableReturnFoot:id=>id==='a'?{domain:'weiyang-hub',revision:storedRevision,foot:{east:256,north:422,height:-6}}:undefined,originalReturnAllowed:x=>allowed&&x.principal==='a'});
 const offer=()=>r.packet('a',7)?.offer;
 assert.equal(offer(),null);allowed=true;storedRevision=6;assert.equal(offer(),null);storedRevision=7;
 const action=(action:'balance'|'open'|'close',gate:'outer'|'inner'|'west')=>{const p=r.packet('a',7)!;assert.equal(p.offer?.gate,gate);assert.equal(p.offer?.action,action);assert(r.action('a',7,p.offer!));};
 const drive=(gate:'outer'|'inner'|'west',target:number)=>{
  yaw=Math.PI;action('balance',gate);action('open',gate);
  for(let i=0;i<40;i++){now+=100;assert(r.tick());}
  assert.equal(r.packet('a',7)?.phase,'open');
  while(north-target>1e-6){const previous=c();now+=100;const n=Math.max(target,north-.2);assert(r.geometry.step(previous.foot,{east:256,north:n,height:-6},()=>undefined));north=n;r.observeAccepted(previous,c());}
  yaw=0;action('close',gate);for(let i=0;i<40;i++){now+=100;assert(r.tick());}
  assert.equal(r.packet('a',7)?.phase,'sealed');assert(!r.sealedPortReceipt(c()));
 };
 drive('outer',414.29);drive('inner',408.7);
 while(north>320.8){const previous=c();now+=100;const n=Math.max(320.8,north-.25);assert(r.geometry.step(previous.foot,{east:256,north:n,height:-6},()=>undefined));north=n;r.observeAccepted(previous,c());}
 drive('west',318.94);
 yaw=0;assert.equal(offer(),null);assert(!r.sealedPortReceipt(c()));
 console.log('D07_DURABLE_RETURN '+JSON.stringify({north,revision:r.packet('a',7)?.revision,forwardReceipt:false}));
});
