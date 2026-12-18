/** Isolated saved mountain foot at the existing certified gate approach.
 * No storyline unlock, transfer receipt or ride is seeded. */
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {loadOriginalFrontRidgeConnector} from '../../src/client/engine/world/original-front-ridge-connector';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch&&resolve(process.argv[2]!).startsWith(resolve(scratch)+sep),'isolated ledger required');
const source=await loadOriginalFrontRidgeConnector({fetchBytes:async uri=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer});
const east=300,north=665,height=source.support.sample(east,north)?.heightH;
assert.equal(height,347,'original gate approach must retain its certified ground');
const cloudAscent=process.argv.includes('--summit-cloud-ascent');
const summitDock=cloudAscent||process.argv.includes('--summit-dock-art');
let previousCloudFoot;
if(cloudAscent){
 const certified=readFileSync(resolve(scratch,'..','run-eaf396bc68394c34829f8525e2c44ffc','evidence','upper-ropeway-ordinary.json'));
 assert.equal(createHash('sha256').update(certified).digest('hex'),'192bc70e8e99cda5d9b90612b5d5fd9b90335f6ee414a40f24c1d8a61de54554');
 const {landed}=JSON.parse(certified.toString());assert(landed.domain==='summit'&&landed.p.grounded&&!landed.ride.locked&&landed.p.height===347);
 previousCloudFoot={east:landed.p.east,north:landed.p.north,height:landed.p.height,yaw:landed.p.yaw};
}
const ledger=createAnonymousGuestLedger(resolve(process.argv[2]!),{secureCookie:false});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,domain:summitDock?'summit':'mountain',revision:1,
  foot:previousCloudFoot??(summitDock?{east:326.77620044978295,north:1669.2164515687334,height:800,yaw:6.005185307179598}:{east,north,height,yaw:0})}));
 ledger.release(binding.principal,owner);console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
