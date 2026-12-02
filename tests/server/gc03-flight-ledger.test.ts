import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import type {IncomingMessage} from 'node:http';
import {once} from 'node:events';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger.js';
import {createAircraftFlight,type AircraftWorld} from '../../src/shared/aircraft-flight.js';
import {createFlightThrust} from '../../src/shared/flight-thrust.js';

test('GC03 flight ledger atomically persists fuel, accepted snapshot and landing; rejects replay and wrong owner',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gc03-flight-'));
 let ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
 const http=createServer((req,res)=>ledger.respond(req,res));http.listen(0,'127.0.0.1');await once(http,'listening');
 try{
  const address=http.address();assert.ok(address&&typeof address!=='string');
  const res=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
  const cookie=res.headers.get('set-cookie')!.split(';')[0]!;
  const req={headers:{cookie}} as IncomingMessage,owner={};
  const b=ledger.bind(req,owner)!;assert.ok(b);
  const feet={east:0,north:0,height:0},checkpoint={domain:'mountain',revision:1,foot:{...feet,yaw:0}};
  assert.ok(ledger.commit(b.principal,owner,b.checkpoint,checkpoint));
  const world:AircraftWorld={contains:()=>true,surfaceAt:()=>({height:0,kind:'snow',slopeDegrees:0,obstacleAhead:0}),sweep:()=>undefined,recoveryAt:()=>feet};
  const craft=createAircraftFlight(world,createFlightThrust(600));
  assert.ok(craft.launchRunway(true,feet,{id:'fixture-runway',start:feet,end:{east:0,north:42,height:0},width:4.4}));
  const idle=ledger.flightFor(b.principal,owner)!;
  const launched={domainRevision:1,state:{revision:1,inputSequence:0,flight:craft.snapshot()!}};
  assert.equal(ledger.commitFlight(b.principal,{},checkpoint,idle,launched,600,undefined,()=>true),undefined);
  assert.equal(ledger.commitFlight(b.principal,owner,checkpoint,idle,launched,600,undefined,()=>false),undefined);
  assert.ok(ledger.commitFlight(b.principal,owner,checkpoint,idle,launched,600,undefined,()=>true));
  const moving={domainRevision:1,state:{revision:2,inputSequence:1,flight:craft.advance(.1,{throttle:'full',turn:0,pitch:0})!}};
  assert.ok(ledger.commitFlight(b.principal,owner,checkpoint,launched,moving,600,undefined,()=>true));
  assert.equal(ledger.commitFlight(b.principal,owner,checkpoint,launched,moving,600,undefined,()=>true),undefined);
  const remaining=ledger.availableFuel(b.principal,owner,600)!;
  assert.ok(remaining<600);assert.ok(Math.abs(remaining-moving.state.flight.fuelSeconds)<1e-7);
  ledger.close();ledger=createAnonymousGuestLedger(dir,{secureCookie:false});
  const owner2={};const restored=ledger.bind(req,owner2)!;
  assert.deepEqual(restored.checkpoint,checkpoint);assert.deepEqual(ledger.flightFor(b.principal,owner2),moving);
  assert.equal(ledger.availableFuel(b.principal,owner2,600),remaining);
  // Isolated transaction boundary test, not evidence of a physically completed flight.
  const landing={east:3,north:4,height:0,yaw:0};
  const landed={domainRevision:1,state:{revision:3,inputSequence:1,flight:{...moving.state.flight,phase:'landed' as const,point:landing}}};
  assert.equal(ledger.commitFlight(b.principal,owner2,checkpoint,moving,landed,600,{...landing,east:999},()=>true),undefined);
  assert.deepEqual(ledger.commitFlight(b.principal,owner2,checkpoint,moving,landed,600,landing,()=>true),{...checkpoint,foot:landing});
  assert.deepEqual(ledger.checkpointForPrincipal(b.principal)?.foot,landing);
  assert.equal(ledger.availableFuel(b.principal,owner2,1200),remaining+600);
 }finally{ledger.close();await new Promise<void>(resolve=>http.close(()=>resolve()));rmSync(dir,{recursive:true,force:true});}
});
