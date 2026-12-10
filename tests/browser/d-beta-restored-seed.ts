/** Isolated test only, no access to production guest state. */
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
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
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,domain:'town',revision:0,foot:{east:254.06,north:172.31,height:11.39,yaw:0}}));
 ledger.release(binding.principal,owner);
 console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
