import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';

const scratch=process.env.DEVSPACE_MANAGED_TEMP,ledgerPath=resolve(process.argv[2]!);
assert(scratch&&ledgerPath.startsWith(resolve(scratch)+sep),'isolated ledger required');
const evidence=resolve(scratch,'..','run-3483c09dc3764f7b94bfc445c9ae84fe','guest-ledger');
const cable=readFileSync(resolve(evidence,'cable-lines-v1.json'));
assert.equal(createHash('sha256').update(cable).digest('hex'),'0f71b5ef0470cb3c909374ca8d29a5b4ea79e74e709d7c2c23aee897bec3a846');
writeFileSync(resolve(ledgerPath,'cable-lines-v1.json'),cable,{flag:'wx'});
// Verified supported H140 frame-side stand. The repaired mechanics above
// are an exact prior browser result; this fixture grants no guest items.
const foot={east:439.98,north:515.98,height:140,yaw:2.6206};
const ledger=createAnonymousGuestLedger(ledgerPath,{secureCookie:false});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,domain:'town',revision:0,foot}));
 ledger.release(binding.principal,owner);console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
