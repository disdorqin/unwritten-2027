import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exactPortalLanding, findReadyDomainPortal, requestPreparedPortalTransfer, type DomainPortalBinding } from '../../../src/client/engine/world/domain-portal-transfer';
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
