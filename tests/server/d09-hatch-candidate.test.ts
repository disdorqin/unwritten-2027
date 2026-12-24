import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Candidate,d09HatchPose} from '../../src/shared/world-v4/space/d09-hatch-geometry';
import {createD09HatchCandidate,readD09HatchIntent} from '../../src/presence/d09-hatch-candidate';
const read=async(p:string)=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
test('D09 uses same actual D07 receipt, separate dock guard, exact selected hatch and occupied sweep; no premature transfer',async()=>{
 const v=await readVerifiedD09Candidate(read),ship='interceptor',other='escort';
 const [e,n]=d09HatchPose(ship,0).leaf.position;
 let t=0,mounted=true,proof=false,service=false,dock=false,occupied=false;
 const context=(id:string)=>({principal:id,domain:'weiyang-hub',revision:7,grounded:true,acceptedAt:t,foot:{east:e+.85,north:n-1.5,height:-5.91}});
 const h=createD09HatchCandidate(v,{mounted:()=>mounted,context,sealedD07:(id,rev)=>proof&&id==='a'?{principal:id,domainRevision:rev,sealedRevision:40}:undefined,
  serviceSealed:(id,rev)=>service&&id==='a'?{principal:id,domainRevision:rev,sealedRevision:80}:undefined,
  dockAllowed:()=>dock,atOriginalHatch:(c,s)=>c.principal==='a'&&s===ship,now:()=>t,bodies:()=>occupied?[{east:e+.85,north:n,height:-6,radius:.28,bodyHeight:1.8}]:[]});
 const open={action:'open',ship,expectedRevision:0};
 assert(!readD09HatchIntent({...open,foot:{east:e,north:n,height:-6}}));
 assert(!h.action('a',7,open));proof=true;assert(!h.action('a',7,open));dock=true;assert(!h.action('a',7,open));service=true;mounted=false;assert(!h.action('a',7,open));mounted=true;
 assert(!h.action('b',7,open));assert(h.action('a',7,open));assert(!h.canTraverse('a',7,ship));assert(!h.canTraverse('a',7,other));
 occupied=true;t=100;assert(!h.tick(ship));assert.equal(h.snapshot(ship)?.step,0);
 occupied=false;for(let i=0;i<20;i++){t+=100;assert(h.tick(ship));assert(!h.tick(ship));}
 assert.equal(h.snapshot(ship)?.phase,'open');assert.equal(h.snapshot(other)?.phase,'closed');
 assert(h.canTraverse('a',7,ship));assert(!h.canTraverse('b',7,ship));assert(!h.canTraverse('a',8,ship));
 dock=false;assert(!h.canTraverse('a',7,ship));dock=true;
 assert(h.action('a',7,{action:'close',ship,expectedRevision:h.snapshot(ship)!.revision}));
 for(let i=0;i<20;i++){t+=100;assert(h.tick(ship));}
 assert.equal(h.snapshot(ship)?.phase,'closed');assert(!h.canTraverse('a',7,ship));
});