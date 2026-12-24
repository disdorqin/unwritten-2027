import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Expedition,attachD19Threshold,attachD19BerthSupport,readD19BerthRoute} from '../../../src/shared/world-v4/space/d09-expedition-support';
import {readVerifiedD19Threshold} from '../../../src/shared/world-v4/space/d19-threshold-source';
import {readD19LandingSource,d19ClosedHatchProvider,D19_LANDING_DECK_PIN,D19_LANDING_GEAR_PIN,D19_LANDING_RAMP_PIN} from '../../../src/shared/world-v4/space/d19-landing-source';
import {readVerifiedD09Candidate} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
import {readVerifiedD07ServiceRoute} from '../../../src/shared/world-v4/space/d07-service-route-support';
import {D19_LANDING_READY_PINS,readD19LandingReadyIntent} from '../../../src/shared/world-v4/space/d19-landing-wire';
import {readD09FleetPacket} from '../../../src/shared/world-v4/space/d09-fleet-wire';
import {d09NativeShipSelection} from '../../../src/client/engine/world/d09-native-ship-candidate';
const read=async(p:string)=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
test('D19 actual revised client compiled closure owns 25 exact V pins, never old deck, with strict landing readiness wire',async()=>{
 const [base,threshold,landing,hatch,service,route]=await Promise.all([readVerifiedD09Expedition(read),readVerifiedD19Threshold(read),readD19LandingSource(read),readVerifiedD09Candidate(read),readVerifiedD07ServiceRoute(read),readD19BerthRoute(read)]);
 const s=attachD19BerthSupport(attachD19Threshold(base,threshold),landing,route.initialFold,route);
 const {registry,visualDependencies,sourceGridSurfaces}=d09NativeShipSelection(s,hatch,service,()=>0,true,landing),chunk=registry.chunks[0]!;
 assert.equal(chunk.instances.length,25);
 for(const [id,pin] of [['port-dock-expedition',D19_LANDING_DECK_PIN],['d19-expedition-stowed-gear',D19_LANDING_GEAR_PIN],['d19-expedition-folding-ramp',D19_LANDING_RAMP_PIN]] as const){
  const inst=chunk.instances.find(x=>x.instanceId===id)!,asset=chunk.assets!.find(x=>x.assetId===inst.assetId)!;
  assert.equal(asset.visual.lods[0]!.sha256,pin.sha256);assert.deepEqual(visualDependencies.get(pin.uri),[pin]);
 }
 assert(!chunk.assets!.some(x=>x.visual.lods.some(l=>l.uri==='/models/world-v4/space/fleet-r3/dock-deck-lod0.glb')));
 assert.equal((sourceGridSurfaces.get(chunk.chunkId)!.sourceResource as {sha256:string}).sha256,D19_LANDING_DECK_PIN.sha256);
 const h=d19ClosedHatchProvider(hatch,434);
 assert(h.obstacleOnly&&h.blocksBody?.({east:274,north:436.63,standH:428.1,radius:.28,bodyHeight:1.8}));
 assert(!h.blocksBody?.({east:274,north:436.63,standH:-5.9,radius:.28,bodyHeight:1.8}));
 const binding={visualLease:'d19-v:12:fixture',supportLease:'d19-s:12:fixture'},intent={ship:'expedition',epoch:12,mountedGeneration:3,...binding,...D19_LANDING_READY_PINS};
 assert.deepEqual(readD19LandingReadyIntent(intent),intent);
 assert.equal(readD19LandingReadyIntent({...intent,gearPin:'0'.repeat(64)}),undefined);
 const p={domain:'weiyang-hub',domainRevision:1,epoch:12,ship:'expedition',pending:false,ready:true,gate:{domain:'weiyang-hub',domainRevision:1,ship:'expedition',phase:'closed',step:0,revision:1,offer:null,actuating:false},threshold:binding,landing:true};
 assert.equal(readD09FleetPacket(p)?.landing,true);
 assert.equal(readD09FleetPacket({...p,landing:false}),undefined);
 const {threshold:_,...missing}=p;assert.equal(readD09FleetPacket(missing),undefined);
 console.log(JSON.stringify({scope:'exact actual source registry and presentation binding only',roots:chunk.instances.length,deck:D19_LANDING_DECK_PIN.sha256,gear:D19_LANDING_GEAR_PIN.sha256,ramp:D19_LANDING_RAMP_PIN.sha256}));
});
