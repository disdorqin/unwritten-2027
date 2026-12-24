import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createD07CanonicalJoint,d07CanonicalJoint,type D07JointPort} from '../../src/presence/d07-canonical-joint';
const foot=(north:number)=>({east:256,north,height:-6});
const c=(now:number,north=295.53,principal='one',revision=7)=>({principal,revision,domain:'weiyang-hub',foot:foot(north),grounded:true,acceptedAt:now});
function fixture(){
 let mounted=true,pressure=true,sweep=true,admitted=true;
 const trace:{left:number;right:number}[]=[];
 const port:D07JointPort={mounted:()=>mounted,current:()=>admitted,
   atValve:(x,side)=>side==='south'?x.foot.north>=294&&x.foot.north<296:x.foot.north>=298&&x.foot.north<299,
   balance:(x,now)=>pressure?{principal:x.principal,domainRevision:x.revision,balancedAt:now}:undefined,
   pressureStillValid:()=>pressure,sweepClear:(_a,b)=>{if(sweep)trace.push(b);return sweep;},
   acceptedSweep:(a,b)=>a.principal===b.principal&&a.revision===b.revision&&a.foot.east===256&&b.foot.east===256};
 const runtime=createD07CanonicalJoint(port);
 return {runtime,trace,setMounted:(x:boolean)=>mounted=x,setPressure:(x:boolean)=>pressure=x,setSweep:(x:boolean)=>sweep=x,setAdmitted:(x:boolean)=>admitted=x};
}
test('D07 requires real mounted authority, same fresh guest/pressure, sequential bounded pair motion and north receipt only after inner seal',()=>{
 const f=fixture(),r=f.runtime;
 f.setMounted(false);assert(!r.balance(c(0),0));f.setMounted(true);
 f.setAdmitted(false);assert(!r.balance(c(0),0));f.setAdmitted(true);
 assert(!r.balance({...c(0),grounded:false},0));assert(!r.balance(c(0),2001));
 f.setPressure(false);assert(!r.balance(c(10),10));f.setPressure(true);
 assert(r.balance(c(20),20));assert(!r.open(c(21,295.53,'two'),21));assert(!r.open(c(21,295.53,'one',8),21));
 assert(!r.open(c(2021),2021));assert(r.balance(c(2022),2022));
 assert(r.open(c(2023),2023));assert(!r.tick(c(2070),2070));
 f.setSweep(false);assert(!r.tick(c(2200),2200));assert.deepEqual([r.snapshot().left,r.snapshot().right],[0,0]);
 f.setSweep(true);f.setPressure(false);assert(!r.tick(c(2201),2201));f.setPressure(true);
 let now=2202;for(let i=0;i<40;i++,now+=100){assert(r.tick(c(now),now));assert(!r.tick(c(now),now));}
 assert.equal(r.snapshot().phase,'open');assert.equal(f.trace.length,40);
 assert.deepEqual(f.trace[19],{left:20,right:0});assert.deepEqual(f.trace[39],{left:20,right:20});
 assert(!r.sealedNorthReceipt(c(now,298),now));assert(!r.close(c(now,298),now));
 assert(!r.observeAcceptedSweep(c(now,295.5),c(now+10,298.1),now+10),'no synthetic jump crossing');
 let n=295.5;for(let i=1;i<=11;i++){now+=100;const next=n+.25;r.observeAcceptedSweep(c(now-100,n),c(now,next),now);n=next;}
 assert(r.snapshot().northReached);assert(!r.sealedNorthReceipt(c(now,n),now));assert(r.close(c(now,n),now));
 for(let i=0;i<40;i++){now+=100;assert(r.tick(c(now,n),now));}
 assert.equal(r.snapshot().phase,'sealed');assert.deepEqual(f.trace[59],{left:20,right:0});assert.deepEqual(f.trace[79],{left:0,right:0});
 assert(r.sealedNorthReceipt(c(now,n),now));assert(!r.sealedNorthReceipt(c(now,n,'two'),now));assert(!r.sealedNorthReceipt(c(now,n,'one',8),now));
});
test('D07 actual owner loss abandons receipt and only re-seals on collision-clear bounded ticks',()=>{
 const f=fixture(),r=f.runtime;assert(r.balance(c(0),0));assert(r.open(c(1),1));
 assert(r.tick(c(101),101));assert(r.tick(c(201),201));assert(r.ownerDisconnected('one',202));assert(!r.sealedNorthReceipt(c(202,298),202));
 f.setSweep(false);assert(!r.tick(undefined,302));assert.equal(r.snapshot().left,2);f.setSweep(true);
 assert(r.tick(undefined,402));assert(r.tick(undefined,502));assert.equal(r.snapshot().phase,'sealed');
 assert(!r.sealedNorthReceipt(c(502,298),502));assert.equal(d07CanonicalJoint.stepsPerLeaf,20);
});
test('ordinary visitor restored north of a closed joint can reverse the same physical route without a fabricated dock receipt',()=>{
 const {runtime:r}=fixture();let now=0;
 assert(r.balance(c(now,298.2),now));assert.equal(r.snapshot().direction,'southbound');assert(r.open(c(++now,298.2),now));
 for(let i=0;i<40;i++){now+=100;assert(r.tick(c(now,298.2),now));}
 let n=298.2;for(let i=0;i<17;i++){now+=100;const next=n-.25;r.observeAcceptedSweep(c(now-100,n),c(now,next),now);n=next;}
 assert(n<294);assert(r.snapshot().southReached);assert(!r.snapshot().northReached);
 // Actual south valve is in 294..296; return to its ordinary foot.
 n=294.5;assert(r.close(c(now,n),now));for(let i=0;i<40;i++){now+=100;assert(r.tick(c(now,n),now));}
 assert.equal(r.snapshot().phase,'sealed');assert(!r.sealedNorthReceipt(c(now,n),now));
});