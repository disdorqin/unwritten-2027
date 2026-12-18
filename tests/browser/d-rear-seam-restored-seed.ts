/** Isolated saved mountain foot at the existing certified gate approach.
 * No storyline unlock, transfer receipt or ride is seeded. */
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch&&resolve(process.argv[2]!).startsWith(resolve(scratch)+sep),'isolated ledger required');
const source=await loadOriginalFrontRidgeConnector({fetchBytes:async uri=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer});
const east=300,north=665,height=source.support.sample(east,north)?.heightH;
assert.equal(height,347,'original gate approach must retain its certified ground');
const summitDock=process.argv.includes('--summit-dock-art');
const ledger=createAnonymousGuestLedger(resolve(process.argv[2]!),{secureCookie:false});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,domain:summitDock?'summit':'mountain',revision:summitDock?2:1,
  foot:summitDock?{east:326.77620044978295,north:1669.2164515687334,height:800,yaw:6.005185307179598}:{east,north,height,yaw:0}}));
 ledger.release(binding.principal,owner);console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
