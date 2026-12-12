import {test} from 'node:test';
import assert from 'node:assert/strict';
import {starportDepartureOffer as offer,skyWingDepartureOffer as wing} from '../../../src/client/engine/player/starport-departure-offer';
import {createFittedStarportAssemblySite,starportAssemblyParts} from '../../../src/shared/starport-assembly';
test('original sockets, all receipts, source floor and mounted sky arrival are necessary, not launch authority',()=>{
 const rack=createFittedStarportAssemblySite({east:324,north:657,height:347}),runwayStart={east:320,north:650,height:347};
 const ctx={domain:'mountain',revision:4,foot:{...rack.ignitionPoint,north:rack.ignitionPoint.north-.3},certifiedGround:true,sourceMounted:true,skyArrivalMounted:true,rack,runwayStart};
 const assembly={revision:4,carried:[],installed:starportAssemblyParts,ignited:false};
 const v={domainId:'mountain' as const,domainRevision:4,version:1,assembly,launchReady:false,flight:null,awaitingSky:false};
 assert.equal(offer(v,ctx),'ignite');
 assert.equal(offer({...v,assembly:{...assembly,installed:['snow-wing']}},ctx),undefined);
 assert.equal(offer(v,{...ctx,foot:{...ctx.foot,north:657.1}}),undefined);
 const launch={...v,assembly:{...assembly,ignited:true},launchReady:true},r={...ctx,foot:runwayStart};
 assert.equal(offer(launch,r),'launch');
 for(const deny of [{sourceMounted:false},{skyArrivalMounted:false},{certifiedGround:false},{revision:5},{domain:'sky'},{foot:{...runwayStart,height:349}}])assert.equal(offer(launch,{...r,...deny}),undefined);
 assert.equal(offer({...launch,launchReady:false},r),undefined);
 assert.equal(offer({...launch,awaitingSky:true},r),undefined);
});

test('sky return is offered only at the server edge for the current earned revision',()=>{
 const p={east:1,north:2,height:750};
 const v={domainId:'sky',domainRevision:3,version:1,departure:p,launchReady:true,
  record:{domainRevision:3,revision:0,inputSequence:0,checkpoint:null}} as const;
 assert(wing(v,3,p));assert(!wing(undefined,3,p));assert(!wing(v,4,p));
 assert(!wing({...v,launchReady:false},3,p));assert(!wing(v,3,{...p,height:751}));
 assert(!wing({...v,record:{...v.record,domainRevision:2}},3,p));
});
