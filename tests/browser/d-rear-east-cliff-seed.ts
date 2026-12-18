/** Isolated saved foot on the old east walkway, checked against the very same
 * production rear host. No gate, story, or gear grant; not a full summit tour. */
import {createServer} from 'node:http';
import {resolve,sep,join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
import {createCableLineAuthority} from '../../src/presence/cable-line-authority';
import {createMountedPresenceCablePolicy} from '../../tools/voxel-tavern/town-blockout/mounted-presence-cable-policy';
import eastCliff from '../../src/shared/world-v4/original-rear-east-cliff-pins.json' with {type:'json'};

const scratch=process.env.DEVSPACE_MANAGED_TEMP;
assert(scratch&&resolve(process.argv[2]!).startsWith(resolve(scratch)+sep),'isolated ledger required');
const now=()=>Date.now(),policy=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch:now()-1000,candidateRearConnector:true});
type P={east:number;north:number;height:number;yaw:number};
let leg:{start:P;end:P;lookSign:number}|undefined;
try{
 const group=policy.rear.group.getObjectByName('c2-east-cliff-walkway-boxes');
 assert(group,'old E08 is actually installed');
 const sidecar=JSON.parse(readFileSync('public'+eastCliff.pins[3].uri,'utf8'));
 for(const p of sidecar.floors){
  const centerE=(p.min[0]+p.max[0])/2,centerN=(p.min[1]+p.max[1])/2;
  const c=Math.cos(p.yawRadians),s=Math.sin(p.yawRadians),yaw=Math.atan2(c,s);
  for(const lateral of [0,.40,-.4,.75,-.75]){
   const line:P[]=[];
   for(let i=-4;i<=4;i++){
    const e=centerE+c*i*.15-s*lateral,n=centerN+s*i*.15+c*lateral;
    const height=policy.rear.supportNearFeet(e,n,p.max[2]+.08,.27);
    if(height===undefined)break;
    line.push({east:e+300,north:n+676,height,yaw});
   }
   if(line.length===9&&line.every((point,i)=>policy.mountedGuestMotion.supportsStep('summit',line[Math.max(0,i-1)],point))){
    const left=policy.rear.surfaceAt(centerE-s*4,centerN+c*4)??-Infinity;
    const right=policy.rear.surfaceAt(centerE+s*4,centerN-c*4)??-Infinity;
    leg={start:line[0],end:line.at(-1)!,lookSign:left<right?-1:1};break;
   }
  }
  if(leg)break;
 }
 assert(leg,'no original E08 floor certified for a short keyboard walk');
}finally{policy.dispose();}
writeFileSync(join(scratch!,'rear-east-cliff-fixture.json'),JSON.stringify(leg));
const ledger=createAnonymousGuestLedger(resolve(process.argv[2]!),{secureCookie:false});
const server=createServer((req,res)=>ledger.respond(req,res));
try{
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));
 const address=server.address();assert(address&&typeof address==='object');
 const response=await fetch('http://127.0.0.1:'+address.port+'/presence/guest',{method:'POST',headers:{'x-unwritten-guest':'1'}});
 assert.equal(response.status,204);
 const cookie=response.headers.get('set-cookie')!.split(';')[0]!,owner={},binding=ledger.bind({headers:{cookie}} as any,owner)!;
 assert(binding);assert(ledger.commit(binding.principal,owner,binding.checkpoint,{...binding.checkpoint,domain:'summit',revision:1,foot:leg.start}));
 ledger.release(binding.principal,owner);console.log(cookie);
}finally{await new Promise<void>(r=>server.close(()=>r()));ledger.close();}
