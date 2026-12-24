/** Isolated restart regression only. Never used by ordinary game startup. */
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch&&resolve(process.argv[2]!).startsWith(resolve(scratch)+sep),'isolated ledger required');
// Explicit test-only selection matching the target host's cookie namespace.
const preview=process.argv.includes('--preview-cookie');
const ledger=createAnonymousGuestLedger(resolve(process.argv[2]!),{secureCookie:preview,previewCookie:preview});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!;
 const east=process.argv[3]==='--east-link',annex=process.argv[3]==='--annex-link';
 const neighborhood=process.argv[3]==='--annex-neighborhood';
 const owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{domain:'sky',revision:1,foot:neighborhood?{east:134.87,north:32,height:750,yaw:Math.PI/2}:annex?{east:97.97,north:-5,height:750,yaw:0}:east?{east:42.6,north:-5,height:750,yaw:Math.PI/2}:{east:-13,north:-12,height:750,yaw:0}}));
 ledger.release(binding.principal,owner);
 console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
