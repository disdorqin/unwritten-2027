/** Isolated saved-operator fixture. Never credits mining ore or modifies a production ledger. */
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {originalCraterWorkshopSites} from '../../src/shared/original-crater-workshop-sites';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch&&resolve(process.argv[2]!).startsWith(resolve(scratch)+sep));
const ledger=createAnonymousGuestLedger(resolve(process.argv[2]!),{secureCookie:false});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 const s=originalCraterWorkshopSites.find(s=>s.id==='turnout')!;
 const yaw=Math.atan2(s.target.east-s.foot.east,s.target.north-s.foot.north);
 assert(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:'west',revision:1,foot:{...s.foot,yaw}}));
 ledger.release(binding.principal,owner);console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
