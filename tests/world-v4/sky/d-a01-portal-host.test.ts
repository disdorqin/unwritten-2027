import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exactPortalLanding, hostGroundingMode, resolveHostGrounding, unresolvedAuthoritativeRestore, canGroundFromPendingWorkset, findReadyDomainPortal, withinPortalReach, requestPreparedPortalTransfer, retainCurrentPortalLease, type DomainPortalBinding } from '../../../src/client/engine/world/domain-portal-transfer';
import { DomainTransitionWorksets } from '../../../src/client/engine/world/domain-transition-worksets';

const portal: DomainPortalBinding = { portalId: 'original-summit-sky', fromDomain: 'summit', toDomain: 'sky',
  sourceAnchor: { east: 324, north: 656.64, height: 347, frameId: 'summit' },
  targetFoot: { east: -14, north: -250, height: 796, frameId: 'sky' }, radius: 2 };
test('E/touch offers only the unique reachable authored portal', () => {
  assert.equal(findReadyDomainPortal([portal], 'summit', () => true), portal);
  assert.equal(findReadyDomainPortal([portal], 'town', () => true), undefined);
  assert.equal(findReadyDomainPortal([portal], 'summit', () => false), undefined);
  assert.equal(findReadyDomainPortal([portal, {...portal, portalId: 'duplicate'}], 'summit', () => true), undefined);
  assert.equal(findReadyDomainPortal([{...portal, targetFoot: {east: 1, north: 1}}], 'summit', () => true), undefined);
});
test('cheap portal reach rejects remote and wrong-height feet before S, preserves inclusive boundary',()=>{
  const {east,north,height}=portal.sourceAnchor;
  const h=height!;
  for(const d of [0,.2,1.99,2,2.01,20,1000]){
    for(const dy of [0,.2,2,3]){
      const p={east:east+d,north,height:h+dy};
      assert.equal(withinPortalReach(portal,p),Math.hypot(p.east-east,p.north-north,p.height-h)<=portal.radius);
    }
  }
  assert.equal(withinPortalReach(portal,{east,north,height:h+2}),true);
  assert.equal(withinPortalReach(portal,{east,north,height:h+2.001}),false);
  assert.equal(withinPortalReach(portal,{east,north}),false);
  assert.equal(withinPortalReach(portal,{east:NaN,north,height:h}),false);
  assert.equal(withinPortalReach({...portal,radius:Infinity},{east,north,height:h}),false);
});
test('landing requires exact floor and body clearance, never another level', () => {
  const sample = (topH: number) => (h: number, d: number) => {
    assert.equal(h, 796.12); assert.equal(d, 0.24); return {topH};
  };
  assert.equal(exactPortalLanding(796, sample(796.03), () => true), 796.03);
  assert.equal(exactPortalLanding(796, sample(790), () => true), undefined);
  assert.equal(exactPortalLanding(796, sample(796.03), () => false), undefined);
  assert.equal(exactPortalLanding(796, () => undefined, () => true), undefined);
  assert.equal(exactPortalLanding(undefined, () => {throw Error('no query')}, () => true), undefined);
});
test('restored checkpoint never falls back to another floor, even on revision zero or transport reconnect', () => {
  for (const [domain, revision] of [['town', 0], ['town', 5], ['underground/mine', 4], ['weiyang-hub', 2], ['sky', 1]] as const) {
    const mode = hostGroundingMode(domain, revision, true);
    let spawnQueries = 0;
    const spawn = () => { spawnQueries++; return 790; };
    assert.equal(resolveHostGrounding(mode, () => exactPortalLanding(796, () => ({topH: 790}), () => true), spawn), undefined);
    assert.equal(resolveHostGrounding(mode, () => exactPortalLanding(796, () => ({topH: 796}), () => false), spawn), undefined);
    assert.equal(resolveHostGrounding(mode, () => undefined, spawn), undefined);
    assert.equal(resolveHostGrounding(mode, () => exactPortalLanding(796, () => ({topH: 796.03}), () => true), spawn), 796.03);
    assert.equal(spawnQueries, 0);
  }
  assert.equal(resolveHostGrounding(hostGroundingMode('town', 0, false), () => {throw Error('no checkpoint');}, () => 5.72), 5.72);
  for (const mode of [hostGroundingMode('town', 1, false), hostGroundingMode('sky', 0, false), hostGroundingMode('town', NaN, true)]) {
    assert.equal(resolveHostGrounding(mode, () => {throw Error('unresolved checkpoint');}, () => {throw Error('forbidden spawn');}), undefined);
  }
});
test('unresolved authoritative restore holds only the exact saved domain-foot until support is ready',()=>{
 const saved={east:522.51,north:355.5,height:26,yaw:1.23};
 const mode=hostGroundingMode('town',0,true);
 assert.deepEqual(unresolvedAuthoritativeRestore(mode,'town','town',saved,false),saved);
 assert.equal(canGroundFromPendingWorkset(mode,'town','town',saved,false),false,'a generic workset landing cannot replace an unresolved accepted host checkpoint');
 assert.equal(canGroundFromPendingWorkset(mode,'town','town',saved,true),true);
 assert.equal(unresolvedAuthoritativeRestore(mode,'town','town',saved,true),undefined);
 assert.equal(unresolvedAuthoritativeRestore(mode,'mountain','town',saved,false),undefined);
 assert.equal(unresolvedAuthoritativeRestore(hostGroundingMode('town',0,false),'town','town',saved,false),undefined);
 assert.equal(unresolvedAuthoritativeRestore(mode,'town','town',{...saved,height:NaN},false),undefined);
});
test('target S failure releases speculative destination without sending authority request', async () => {
  const worksets = new DomainTransitionWorksets();
  let released = 0, requested = 0;
  const reply = await requestPreparedPortalTransfer({
    worksets, currentDomain: 'summit', currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => exactPortalLanding(796, () => ({topH: 790}), () => true) !== undefined,
    releasePreparedTarget: () => {released++},
    request: async () => {requested++; throw Error('must not send')},
  });
  assert.equal(reply.kind, 'rejected'); assert.equal(requested, 0); assert.equal(released, 1);
  assert.deepEqual([...worksets.activeDomains('summit')], ['summit']);
});
test('late preparation after hide, reconnect or device loss never overwrites a current lease or sends a request', async () => {
  const worksets = new DomainTransitionWorksets();
  let owner = new AbortController();
  const old = owner;
  let complete!: (lease: { release(): void }) => void;
  const staged = new Promise<{ release(): void }>(resolve => { complete = resolve; });
  let staleReleased = 0, currentReleased = 0, requests = 0;
  const next = { release: () => { currentReleased++; } };
  const attempt = requestPreparedPortalTransfer({
    worksets, currentDomain: 'summit', currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => !!retainCurrentPortalLease(await staged, () => owner === old && !old.signal.aborted),
    request: async () => { requests++; throw Error('must not send'); },
  });
  old.abort(); owner = new AbortController();
  assert.equal(retainCurrentPortalLease(next, () => !owner.signal.aborted), next);
  complete({ release: () => { staleReleased++; } });
  assert.equal((await attempt).kind, 'rejected');
  assert.equal(staleReleased, 1); assert.equal(currentReleased, 0); assert.equal(requests, 0);
  assert.deepEqual([...worksets.activeDomains('summit')], ['summit']);
  assert.throws(() => retainCurrentPortalLease({ release: () => { staleReleased++; } }, () => { throw Error('source validation failed'); }), /source validation failed/);
  assert.equal(staleReleased, 2);
});
test('reconnect supersedes a pending preparation even when the source and target are unchanged',async()=>{
 const worksets=new DomainTransitionWorksets();let complete!:(v:boolean)=>void,release=0,requests=0;
 const old=requestPreparedPortalTransfer({worksets,currentDomain:'summit',currentFoot:portal.sourceAnchor,sourceReady:true,portal,
  prepareTarget:()=>new Promise<boolean>(r=>{complete=r}),validateSource:()=>true,
  releasePreparedTarget:()=>{release++},request:async()=>{requests++;return {kind:'rejected',requestId:'old',reason:'unexpected'};}});
 const oldId=worksets.preparedTargetIdentity;worksets.clear();
 assert(worksets.prepareTarget('summit',{targetDomain:'sky',targetFoot:portal.targetFoot}));
 const newId=worksets.preparedTargetIdentity;assert.notEqual(oldId,newId);
 complete(true);const reply=await old;
 assert.equal(reply.kind,'rejected');assert.equal(reply.kind==='rejected'&&reply.reason,'target-preflight-superseded');
 assert.equal(requests,0);assert.equal(release,0);assert.equal(worksets.preparedTargetIdentity,newId);
});
test('late server denial cannot cancel the newer same-target preflight',async()=>{
 const worksets=new DomainTransitionWorksets();let reply!:(v:{kind:'rejected';requestId:string;reason:string})=>void,release=0;
 const old=requestPreparedPortalTransfer({worksets,currentDomain:'summit',currentFoot:portal.sourceAnchor,sourceReady:true,portal,
  releasePreparedTarget:()=>{release++},request:()=>new Promise(r=>{reply=r})});
 worksets.clear();assert(worksets.prepareTarget('summit',{targetDomain:'sky',targetFoot:portal.targetFoot}));
 const newId=worksets.preparedTargetIdentity;reply({kind:'rejected',requestId:'old',reason:'disconnected'});
 assert.equal((await old).kind,'rejected');assert.equal(release,0);assert.equal(worksets.preparedTargetIdentity,newId);
});
test('actual accepted footprint retains source until exact target readiness', async () => {
  const worksets = new DomainTransitionWorksets();
  const reply = await requestPreparedPortalTransfer({
    worksets, currentDomain: 'summit', currentFoot: portal.sourceAnchor, sourceReady: true, portal,
    prepareTarget: async () => true,
    request: async () => {
      assert.deepEqual([...worksets.activeDomains('summit')], ['summit', 'sky']);
      assert.equal(worksets.accept({sourceDomain: 'summit', sourceFoot: portal.sourceAnchor,
        targetDomain: 'sky', targetFoot: portal.targetFoot}), true);
      return {kind: 'accepted', requestId: 'x', domain: 'sky', revision: 1, landing: {...portal.targetFoot, height: 796, yaw: 0}};
    },
  });
  assert.equal(reply.kind, 'accepted');
  assert.deepEqual([...worksets.activeDomains('sky')], ['sky','summit']);
  assert.equal(worksets.completeWhenTargetReady('sky', false), undefined);
  assert.ok(worksets.completeWhenTargetReady('sky', true));
  assert.deepEqual([...worksets.activeDomains('sky')], ['sky']);
});
