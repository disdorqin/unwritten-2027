import test from 'node:test';import assert from 'node:assert/strict';
import {requestOriginalX01Departure as request,type X01DeparturePorts} from '../../../tools/asset-pipeline/import-source/sky-space-core/x01-mounted-departure-read';
import {THRESHOLD_ASSET,THRESHOLD_GRAPH,THRESHOLD_PROOF} from '../../../tools/asset-pipeline/import-source/sky-space-core/expedition-threshold-interlocks';
test('isolated contract: real host owns issuance; reject candidate, stale/foreign seats, retiring leases',()=>{
 const owner={},other={},sel={ship:'ship1',berth:'b1',generation:1,selectionDigest:'a'.repeat(64)};
 const s={...sel,principal:'p',domainRevision:9,live:true,pc:true,pilotSeated:true,atOriginalBerth:true};
 const l={...sel,scope:'offline-candidate',candidateOnly:true,mountAllowed:false,graph:THRESHOLD_GRAPH,proof:THRESHOLD_PROOF,visualPin:THRESHOLD_ASSET.visualSha256,supportPin:THRESHOLD_ASSET.supportSha256,visualLease:'V1',supportLease:'S1'};
 let writes=0,flip=false,event:ReturnType<X01DeparturePorts['departOnce']>;
 const h:X01DeparturePorts={seat:o=>o===owner?s:undefined,lease:()=>l,departOnce(_o,a,_b,g){if(flip)l.supportLease='S2';if(!g())return;
 if(!event){writes++;event={...a,eventId:'server-d1',departureRevision:1};}return event;}};
 assert.equal(request(owner,h),undefined);assert.equal(writes,0);
 l.scope='mounted-game';l.candidateOnly=false;l.mountAllowed=true;assert.equal(request(other,h),undefined);
 s.pilotSeated=false;assert.equal(request(owner,h),undefined);s.pilotSeated=true;s.pc=false;assert.equal(request(owner,h),undefined);s.pc=true;
 l.generation=2;assert.equal(request(owner,h),undefined);l.generation=1;flip=true;assert.equal(request(owner,h),undefined);assert.equal(writes,0);
 flip=false;assert.equal(request(owner,h)?.eventId,'server-d1');assert.equal(request(owner,h)?.eventId,'server-d1');assert.equal(writes,1);
});
