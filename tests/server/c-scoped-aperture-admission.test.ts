import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readScopedApertureSource,type ScopedApertureSource,type CScopedFoot} from '../../src/server/c-scoped-aperture-readiness';
import {createScopedApertureAdmission,scopedApertureOwnerReadiness,type CScopedContact,type CScopedEntryReceipt,type CScopedMountedOwner} from '../../src/presence/c-scoped-aperture-admission';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../src/presence/world-domain-registry';
const groups=['mine','river','city','palace'] as const;
const sources=Object.fromEntries(groups.map(g=>[g,readScopedApertureSource(resolve('public/models'),g)])) as Record<typeof groups[number],ScopedApertureSource>;
const owner=(s:ScopedApertureSource):CScopedMountedOwner=>({
 group:s.group,domainId:s.domainId,ownerChunk:s.ownerChunk,envelopeSha256:s.envelopeSha256,registrySha256:s.registrySha256,sourceSupportSha256:s.sourceSupportSha256,
 oldVisualSha256:s.oldVisualSha256,newVisualSha256:s.newVisualSha256,oldOwnerHash:s.oldOwnerHash,newOwnerHash:s.newOwnerHash,sourceRevisionSha256:s.sourceRevisionSha256,generation:7,phase:'on',nativeOriginalVisualSha256:s.nativeOwnerPins?.original.sha256??'',nativeOpenVisualSha256:s.nativeOwnerPins?.open.sha256??'',
 originalOldVRetired:true,originalOldSRetired:true,exactSourceSelectorsApplied:true,candidateVReady:true,candidateSReady:true,nativeOpenVisualReady:true,noDuplicateCompanionV:true,scopedCompanionSReady:true,neighborFrontiersSealed:true,routeOnlyFence:true,
});
test('four reviewed exact single-owner sources: legacy chart bounds fail closed, independent chart only proposed',()=>{
 const legacy=validatePresenceWorldDomains(defaultPresenceWorldDomains);
 assert.deepEqual(groups.map(g=>sources[g].currentWire.routeFits),[false,true,true,false]);
 assert(groups.every(g=>sources[g].currentWire.ownerFits===false));
 for(const g of groups){
  const s=sources[g],chart=s.independentChart;
  assert.equal(s.authority,'none');assert.equal(s.entryAllowed,false);assert.equal(chart.registered,false);assert.equal(chart.authority,'none');
  assert.equal(legacy.has(chart.domain.id),false);
  assert.deepEqual(chart.portalWorldFoot,s.oldSafeFoot);
  assert(worldFootToPresenceLocal(legacy.get(s.domainId)!,s.oldSafeFoot));
  const q=worldFootToPresenceLocal(chart.domain,s.oldSafeFoot)!;
  const back=presenceLocalFootToWorld(chart.domain,q)!;
  assert(Math.hypot(back.east-s.oldSafeFoot.east,back.north-s.oldSafeFoot.north,back.height-s.oldSafeFoot.height)<1e-8);
  assert(chart.maxWireRoundTripErrorM<=.009);
  assert(s.worldRoute.every(p=>worldFootToPresenceLocal(chart.domain,p)));
  assert(s.resourceCount>0&&s.selectorCount>0);
 }
 assert.equal(scopedApertureOwnerReadiness(sources.mine,owner(sources.mine)).ready,false);
 assert.equal(scopedApertureOwnerReadiness(sources.palace,owner(sources.palace)).ready,false);
 console.log('C_SCOPED_APERTURE_CHART_SOURCE '+JSON.stringify(groups.map(g=>({group:g,wire:sources[g].currentWire,proposed:sources[g].independentChart,resourceCount:sources[g].resourceCount,selectorCount:sources[g].selectorCount}))));
});
test('same guest route admission requires exact atomic owner, original authority, durable CAS, real accepted step and safe drain',()=>{
 const s=sources.river,id='a'.repeat(32),other='b'.repeat(32),now=1798106400000;
 let mounted:CScopedMountedOwner|undefined,allowed=true,supported=true,write=true;
 let c:CScopedContact={principalId:id,domainId:s.domainId,domainRevision:9,foot:s.oldSafeFoot,connected:true,fresh:true,grounded:true,acceptedAt:now};
 let checkpoint={domain:s.domainId,revision:9,foot:s.oldSafeFoot};
 const ledger=new Map<string,CScopedEntryReceipt>();
 const host={
  readOwner:()=>mounted,contact:(p:string)=>p===id?c:undefined,checkpoint:()=>checkpoint,
  originalContactAllowed:()=>allowed,originalEntrySupports:()=>true,mountedStepSupports:()=>supported,
  readEntry:(p:string)=>ledger.get(p),commitEntry:(_c:CScopedContact,r:CScopedEntryReceipt)=>{if(write)ledger.set(r.principalId,r);return true;},
  clearEntry:(_c:CScopedContact,r:CScopedEntryReceipt)=>ledger.delete(r.principalId),durableEntries:()=>[...ledger.values()]
 };
 const g=createScopedApertureAdmission(s,host);
 assert(!g.admit(id,now));mounted={...owner(s),originalOldVRetired:false};assert(!g.admit(id,now));
 mounted={...owner(s),noDuplicateCompanionV:false};assert(!g.admit(id,now));
 mounted={...owner(s),routeOnlyFence:false};assert(!g.admit(id,now));
 mounted={...owner(s),newOwnerHash:'0'.repeat(64)};assert(!g.admit(id,now));
 mounted=owner(s);allowed=false;assert(!g.admit(id,now));allowed=true;
 write=false;assert(!g.admit(id,now));write=true;
 assert(!g.admit(other,now));assert(g.admit(id,now));assert(!g.admit(id,now+2001));
 const a=s.oldSafeFoot,b=s.boundary,half:CScopedFoot={east:(a.east+b.east)/2,north:(a.north+b.north)/2,height:a.height};
 assert(g.permitsStep(id,a,half,now));assert(!g.permitsStep(other,a,half,now));assert(!g.permitsStep(id,b,half,now));
 supported=false;assert(!g.permitsStep(id,a,half,now));supported=true;
 // Re-created host helper still requires the actual same durable receipt.
 c={...c,foot:half,acceptedAt:now+100};checkpoint={...checkpoint,foot:half};
 assert(createScopedApertureAdmission(s,host).permitsStep(id,half,a,now+100));
 mounted={...owner(s),generation:8};assert(!g.permitsStep(id,half,a,now+100));
 mounted={...owner(s),phase:'drain'};assert(!g.admit(id,now+100));assert(!g.permitsStep(id,half,b,now+100));assert(g.permitsStep(id,half,a,now+100));
 assert(!g.canRetire());assert(!g.releaseAtSource(id,now+100));
 c={...c,foot:a,acceptedAt:now+200};checkpoint={...checkpoint,foot:a};
 assert(g.releaseAtSource(id,now+200));assert(g.canRetire());assert(!g.admit(id,now+200));
});
