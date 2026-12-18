import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareOriginalMineRecovery,originalMineRecoveryCommitMatches} from '../../../src/client/engine/world/prepare-original-mine-recovery';
import type {ProtectedArrival} from '../../../src/client/engine/network/legacy-transport-bridge';
const a:ProtectedArrival={sourceDomain:'underground/mine',targetDomain:'underground/mine',sourceRevision:2,foot:{east:-81.30073149342284,north:183.61342835664468,height:-91,yaw:0},receipt:{kind:'reconnect-fire',tripId:9}};
test('the exact existing same-domain server receipt, not a cross-domain portal, owns commit',async()=>{
 let current:ProtectedArrival|undefined=a,prepare=true,accepted=true;const trace:string[]=[];
 const p={readCurrent:()=>current,prepare:async()=>{trace.push('prepare');return prepare},release:()=>{trace.push('release')},request:async()=>{trace.push('server');return accepted?{kind:'accepted' as const,requestId:'1',domain:a.targetDomain,revision:3,landing:a.foot}:{kind:'rejected' as const,requestId:'1',reason:'server-denied'}}};
 assert.equal((await prepareOriginalMineRecovery(a,p)).kind,'accepted');assert.deepEqual(trace.splice(0),['prepare','server']);
 prepare=false;assert.equal((await prepareOriginalMineRecovery(a,p)).kind,'rejected');assert.deepEqual(trace.splice(0),['prepare','release']);
 prepare=true;accepted=false;assert.equal((await prepareOriginalMineRecovery(a,p)).kind,'rejected');assert.deepEqual(trace.splice(0),['prepare','server','release']);
 assert.equal((await prepareOriginalMineRecovery(a,{...p,prepare:async()=>{current=undefined;trace.push('prepare');return true;}})).kind,'rejected');assert.deepEqual(trace.splice(0),['prepare','release']);
 for(const sourceDomain of ['underground/crystal','underground/warrior-city','underground/palace','underground/link/minus140-to-minus165','underground/link/minus165-to-minus190','underground/unknown']){
  current={...a,sourceDomain};accepted=true;assert.equal((await prepareOriginalMineRecovery(current,p)).kind,sourceDomain==='underground/unknown'?'rejected':'accepted');assert.deepEqual(trace.splice(0),sourceDomain==='underground/unknown'?[]:['prepare','server']);
 }
 current={...a,receipt:{kind:'lift',tripId:9}};assert.equal((await prepareOriginalMineRecovery(current,p)).kind,'rejected');assert.deepEqual(trace,[]);
});


test('same-domain camp landing commits only the exact protected next-revision receipt',()=>{
 const domain='underground/mine',foot={east:-81.3,north:183.61,height:-91,yaw:2.9};
 const a={sourceDomain:domain,targetDomain:domain,sourceRevision:6,foot:{...foot,yaw:0},receipt:{kind:'reconnect-fire' as const,tripId:8}};
 const r={kind:'accepted' as const,requestId:'mine-camp',domain,revision:7,landing:foot};
 assert(originalMineRecoveryCommitMatches(a,domain,6,r));
 assert(!originalMineRecoveryCommitMatches(a,domain,5,r));
 assert(!originalMineRecoveryCommitMatches(a,domain,6,{...r,revision:8}));
 assert(!originalMineRecoveryCommitMatches(a,domain,6,{...r,landing:{...foot,yaw:NaN}}));
 assert(!originalMineRecoveryCommitMatches(a,domain,6,{...r,landing:{...foot,east:-81}}));
 assert(!originalMineRecoveryCommitMatches({...a,sourceDomain:'underground/crystal'},domain,6,r));
 assert(!originalMineRecoveryCommitMatches({...a,receipt:{kind:'ferry',tripId:8}},domain,6,r));
});
