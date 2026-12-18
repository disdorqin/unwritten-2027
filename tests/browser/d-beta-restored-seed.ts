import {createHash as digestCheckpoint} from 'node:crypto';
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
 // Only the previously observed formal station foot (run-3fbb17a9).
 // Neither cable mechanics, inventory nor session permissions are seeded.
 if(process.argv[3]==='--cabinet-repair-resume')foot={east:522.33,north:355.44,height:26,yaw:1.2380183696229552};
 // Native egress at the original upper stop, observed in the prior full outbound run.
 if(process.argv[3]==='--rail-return-stop')foot={east:338.25,north:242.5,height:25.76,yaw:6.241192583111217};
 const surveyNext=process.argv[3]==='--survey-next-corner';
 const surveyReturn=process.argv[3]==='--survey-after-seam';
 const surveyRoad=process.argv[3]==='--survey-weight-road';
 const surveyCorner=surveyNext||process.argv[3]==='--survey-failed-corner';
 if(surveyCorner)foot={east:491.38,north:751.62,height:56.52,yaw:4.576823428255296};
 if(surveyNext){
  const saved=readFileSync(resolve(scratch,'..','run-ab429d18d43941dbb80a8249b9c08bfe','guest-ledger','97db64ecbf3f69b8ef831081fc91e13233ace040b74bd07d655a1a922af06ad4.json'));
  assert.equal(digestCheckpoint('sha256').update(saved).digest('hex'),'4c388f50da703ac77acd52a961a3c604693106204771658b9dc1cdc87695d604');
  const checkpoint=JSON.parse(saved.toString('utf8')).checkpoint;
  assert.equal(checkpoint.domain,'mountain');assert.equal(checkpoint.revision,1);
  foot=checkpoint.foot;
 }

 if(surveyReturn||surveyRoad){
  const previous=surveyRoad?
   {run:'run-b7ab22de08884ad09073763742b65cef',filename:'c28c5c271007e9cc9b31864aa13d2160a0ba2dbf0867751f3055d7401f7c9646.json',sha:'ed6682a68f4203ca0d735bcf31e20d88ce90cefa6114b6f5e339e6a25e17b3b8',revision:0}:
   {run:'run-9afab1a17be7457c8f13af401f2143e6',filename:'d6414a9354638fc51cfb9bdb006dcea2ae879cb6f6fbc9e64a25c3efa066519b.json',sha:'fe7d7332c2e8ab98120842a6091ecff883f8b3ce90d2e0e537f415b70a24ca22',revision:2};
  const saved=readFileSync(resolve(scratch,'..',previous.run,'guest-ledger',previous.filename));
  assert.equal(digestCheckpoint('sha256').update(saved).digest('hex'),previous.sha);
  const checkpoint=JSON.parse(saved.toString('utf8')).checkpoint;
  assert.equal(checkpoint.domain,'town');assert.equal(checkpoint.revision,previous.revision);
  foot=checkpoint.foot;
 }
 const dock=process.argv[3]==='--town-dock-restore';
 if(process.argv[3]==='--town-overhang-204'||dock){
  const east=dock?522.33:362.2,north=dock?355.44:507.1;
  const src=await loadOriginalFrontRidgeConnector({fetchBytes:async uri=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer});
  const height=src.support.sample(east,north)?.heightH;
  assert(height!==undefined&&Number.isFinite(height)&&(dock?height===26:Math.abs(height-9.15)<.6),'pinned ridge support at diagnostic checkpoint');
  foot={east,north,height,yaw:0};
 }
 // The after-seam fixture is a fresh isolated visitor at the audited
 // town foot, not a replay of someone else's authenticated transfer.
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,domain:surveyCorner?'mountain':'town',revision:surveyCorner?1:0,foot}));
 ledger.release(binding.principal,owner);
 console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
