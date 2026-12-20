/** Isolated restart regression only; never modifies production data. */
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createUndergroundFirstShaftFileStore} from '../../src/presence/underground-first-shaft-runtime';
import {firstFallBed} from '../../src/client/engine/world/first-fall-landing';
import {originalPumpSockets} from '../../src/client/engine/world/original-pump-interaction';
import {secondMineToWorld,secondMineWorldFrame} from '../../src/shared/underground-second-mine-presence-domain';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch&&resolve(process.argv[2]!).startsWith(resolve(scratch)+sep),'isolated ledger required');
const ledger=createAnonymousGuestLedger(resolve(process.argv[2]!),{secureCookie:false});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 const source=JSON.parse(readFileSync('public/models/world-v4/legacy/original-second-shaft-arrival-r1/support.json','utf8'));
 const craterSurface=process.argv.includes('--crater-surface-material'),upper=process.argv.includes('--upper'),nearPier=process.argv.includes('--near-pier'),pump=process.argv.includes('--pump-bench');
 const socket=originalPumpSockets.pump;
 const pumpFoot={...socket.foot,yaw:Math.atan2(socket.aim.east-socket.foot.east,socket.aim.north-socket.foot.north)};
 const rockProof=process.env.UW4_DAOT_MINE_ROCK_PROOF==='1';
 const bend=process.argv.includes('--mine-bend-scout');
 const pickaxe=bend||process.argv.includes('--first-mine-pickaxe'),firstBed=rockProof||pickaxe;
 if(bend){
  const prior=readFileSync(resolve(scratch,'..','run-953a59c7ffc8469bb5979d5c8c11dfe0','evidence','mine-camp-pickaxe.json'));
  assert.equal(createHash('sha256').update(prior).digest('hex'),'47956c1978330fecfdc0d53337a00f323b5a5b5eecd2e84574be771f6f32b5db');
  const end=JSON.parse(prior.toString()).final;
  assert(end.pose.grounded&&end.domain==='underground/mine'&&end.rev===1&&Math.hypot(end.pose.east-4.27,end.pose.north-162.48)<.01);
 }
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,
  domain:craterSurface?'west':firstBed?firstFallBed.domainId:upper?'underground/mine':'underground/mine-2',revision:1,
  // Durable shaft arrival from a genuine same-guest repair/return witness.
  foot:craterSurface?{east:-124.8922405728251,north:178.91014327552406,height:-24.22269,yaw:1.9144372352752264}:bend?{east:4.27,north:162.48,height:-91,yaw:1.946429872228393}:firstBed?{east:firstFallBed.east,north:firstFallBed.north,height:firstFallBed.height,yaw:1.7784131865189075}:pump?pumpFoot:nearPier?{...secondMineToWorld({east:0,north:124.6,height:0}),yaw:-secondMineWorldFrame.yaw}:{...(upper?source.upper:source.lower),yaw:source.frame.yaw+(upper?Math.PI:0)}}));
 // The restricted local fixture exercises the ferry after prior descent.
 // No production path receives this checkpoint or its admission state.
 if(nearPier||pump||pickaxe||process.argv.includes('--lower-admitted'))createUndergroundFirstShaftFileStore(resolve(process.argv[2]!)).save({version:1,revision:1,lastTripId:1,
  entry:{well:{kind:'open',openedBy:binding.principal,firstFallPending:false},players:[{playerId:binding.principal,hasEntered:true,mode:'survival'}]}});
 ledger.release(binding.principal,owner);console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
