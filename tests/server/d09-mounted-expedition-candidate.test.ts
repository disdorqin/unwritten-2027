import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Expedition} from '../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD09Candidate} from '../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../src/shared/world-v4/space/d07-service-route-support';
import {readVerifiedD07Candidate} from '../../src/shared/world-v4/space/d07-verified-candidate';
import {createD07SourceHost} from '../../src/presence/d07-approach-source-host';
import {composeD07ServiceGeometry} from '../../src/presence/d07-service-mounted-candidate';
import {createMountedD09ExpeditionCandidate} from '../../src/presence/d09-mounted-expedition-candidate';
const read=async(n:string)=>Uint8Array.from(await readFile(n.startsWith('/models/')?'public'+n:n)).buffer;
test('D09 exact source host preserves physical docking route, separate permission and same owner hatch sweep',async()=>{
 const [v,h,s,a]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD09Candidate(read),readVerifiedD07ServiceRoute(read),readVerifiedD07Candidate(read)]);
 const service=composeD07ServiceGeometry(s,createD07SourceHost(a,()=>({left:0,right:0})),()=>0);
 let foot={east:256,north:422,height:-6},now=0,allowed=false,proof=true;
 const c=(id='guest')=>({principal:id,revision:7,domain:'weiyang-hub',foot,grounded:true,acceptedAt:now});
 const hst=createMountedD09ExpeditionCandidate(v,h,s,service,{mounted:()=>true,context:id=>c(id),now:()=>now,bodies:()=>[{...foot,radius:.28,bodyHeight:1.8}],
  sealedCanonical:(id,rev)=>proof?{principal:id,domainRevision:rev,sealedRevision:84}:undefined,sealedService:x=>proof?{principal:x.principal,domainRevision:x.revision,sealedRevision:252}:undefined,
  originalDockAllowed:()=>allowed,yaw:()=>0});
 const walk=(e:number,n:number)=>{
  const start=foot,count=Math.max(1,Math.ceil(Math.hypot(e-start.east,n-start.north)/.22));
  for(let i=1;i<=count;i++){const q=hst.geometry.step(foot,{east:start.east+(e-start.east)*i/count,north:start.north+(n-start.north)*i/count,height:foot.height},()=>undefined);
   assert(q,'source host blocked '+JSON.stringify(foot));foot=q;now+=100;}
 };
 walk(274,422);walk(274,434.12);
 const intent={ship:'expedition',action:'open',expectedRevision:0};
 assert(!hst.action('guest',7,intent));allowed=true;proof=false;assert(!hst.action('guest',7,intent));proof=true;
 assert(!hst.action('guest',7,{...intent,ship:'escort'}));assert(hst.action('guest',7,intent));
 for(let i=0;i<20;i++){now+=100;assert(hst.tick());}
 assert.equal(hst.snapshot()?.step,20);assert(hst.permitsStep('guest',7,{east:274,north:436.5,height:-5.94},{east:274,north:436.8,height:-5.94}));
 assert(!hst.permitsStep('other',7,{east:274,north:436.5,height:-5.94},{east:274,north:436.8,height:-5.94}));
 walk(274,437.6);assert(foot.north>=437.6&&foot.height>-6);
 console.log('D09_SOURCE_HOST '+JSON.stringify({foot,snapshot:hst.snapshot(),scope:'candidate host fixture only, no actual mounted game or orbital grant'}));
});
