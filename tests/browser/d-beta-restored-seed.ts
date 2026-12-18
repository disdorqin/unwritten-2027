/** Isolated test only, no access to production guest state. */
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import {readFileSync} from 'node:fs';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch&&resolve(process.argv[2]!).startsWith(resolve(scratch)+sep),'isolated ledger required');
const ledger=createAnonymousGuestLedger(resolve(process.argv[2]!),{secureCookie:false});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!;
 const owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 let foot={east:254.06,north:172.31,height:11.39,yaw:0};
 const dock=process.argv[3]==='--town-dock-restore',approach=process.argv[3]==='--town-station-approach';
 if(approach){
  // Earlier accepted ordinary activation point, before the whole ascent.
  // Intentionally do not preset H26 or any station/rail state.
  foot={east:499.9946639309133,north:266.8751449549705,height:13.848354975908878,yaw:.004};
 }
 if(process.argv[3]==='--town-overhang-204'||dock){
  const east=dock?522.42:362.2,north=dock?355.47:507.1;
  const src=await loadOriginalFrontRidgeConnector({fetchBytes:async uri=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer});
  const height=src.support.sample(east,north)?.heightH;
  assert(height!==undefined&&Number.isFinite(height)&&(dock?height===26:Math.abs(height-9.15)<.6),'pinned ridge support at diagnostic checkpoint');
  foot={east,north,height,yaw:0};
 }
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,domain:'town',revision:0,foot}));
 ledger.release(binding.principal,owner);
 console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
