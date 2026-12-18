import {test} from 'node:test';
import assert from 'node:assert/strict';
import {originalFerryOffer,originalFerryVisualFoot,prepareOriginalFerryArrival,originalFerryCommitMatches} from '../../src/client/engine/world/original-ferry-interaction';
import {secondMineRegisteredFeet,secondMineToLocal} from '../../src/shared/underground-second-mine-presence-domain';
import type {ProtectedArrival} from '../../src/client/engine/network/legacy-transport-bridge';
const domain='underground/mine-2',p={...secondMineRegisteredFeet.nearPier,grounded:true},far={...secondMineRegisteredFeet.farPier,yaw:0};
test('ferry offer requires actual art and source foot, but only its locked rider may operate while aboard',()=>{
 const view={revision:1,state:'near-docked',progress:0,owned:false,exitReady:false} as const,o={domain,view,foot:p,locked:false,certified:()=>true,artReady:()=>true};
 assert.equal(originalFerryOffer(o)?.intent.operation,'board');assert.deepEqual(originalFerryOffer(o)?.target,secondMineRegisteredFeet.farPier);
 assert(!originalFerryOffer({...o,artReady:()=>false}));assert(!originalFerryOffer({...o,certified:()=>false}));assert(!originalFerryOffer({...o,foot:{...p,east:p.east+2}}));
 assert.equal(originalFerryOffer({...o,locked:true,view:{...view,state:'near-boarded',owned:true},foot:{...p,grounded:false}})?.intent.operation,'pole');
 assert(!originalFerryOffer({...o,locked:true,view:{...view,state:'near-boarded',owned:false}}));
 const foot=originalFerryVisualFoot({...view,state:'traveling-to-far',progress:.5,owned:true})!;
 const local=secondMineToLocal(foot);assert(Math.abs(local.north-137)<1e-8);assert(Math.abs(local.height+.18)<1e-8);
});
test('same-domain ferry preflight uses exact receipt and releases on denial or stale arrival',async()=>{
 const a:ProtectedArrival={sourceDomain:domain,sourceRevision:9,targetDomain:domain,receipt:{kind:'ferry',tripId:5},foot:far};
 const reply={kind:'accepted',requestId:'ferry-001',domain,revision:10,landing:far} as const;
 let current:ProtectedArrival|undefined=a,release=0,requests=0;
 const o={readCurrent:()=>current,prepare:async()=>true,release:()=>{release++},request:async()=>{requests++;return reply}};
 assert.equal((await prepareOriginalFerryArrival(a,o)).kind,'accepted');assert.equal(requests,1);assert.equal(release,0);
 assert(originalFerryCommitMatches(a,domain,9,reply));assert(!originalFerryCommitMatches(a,domain,8,reply));assert(!originalFerryCommitMatches(a,domain,9,{...reply,landing:{...far,east:far.east+1}}));
 assert.equal((await prepareOriginalFerryArrival(a,{...o,prepare:async()=>{current=undefined;return true}})).kind,'rejected');assert.equal(requests,1);assert.equal(release,1);
 current=a;assert.equal((await prepareOriginalFerryArrival(a,{...o,prepare:async()=>false})).kind,'rejected');assert.equal(release,2);
});

test('a ferry tap waits for the original far bank stream, and abort or stale ownership still ends preparation',async()=>{
 const {waitForOriginalFerryWorkset}=await import('../../src/client/engine/world/original-ferry-interaction');
 let busy=true,valid=true,n=0;
 const ready=await waitForOriginalFerryWorkset(()=>busy,()=>valid,async()=>{if(++n===2)busy=false;});
 assert.equal(ready,true);assert.equal(n,2);
 busy=true;valid=true;n=0;
 const stale=await waitForOriginalFerryWorkset(()=>busy,()=>valid,async()=>{if(++n===1)valid=false;});
 assert.equal(stale,false);assert.equal(n,1);assert(busy);
});
