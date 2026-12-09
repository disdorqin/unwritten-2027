import assert from 'node:assert/strict';
import test from 'node:test';
import { DomainTransitionWorksets } from '../src/client/engine/world/domain-transition-worksets';

test('accepted target streams alongside the exact source foot until target S is ready', () => {
  const worksets = new DomainTransitionWorksets();
  assert.equal(worksets.accept({
    sourceDomain: 'town', sourceFoot: { east: 223, north: 180 }, targetDomain: 'mountain',
  }), true);

  assert.deepEqual([...worksets.activeDomains('mountain')].sort(), ['mountain', 'town']);
  assert.deepEqual([...worksets.domainFeet('mountain', { east: 80, north: 90 })], [
    ['mountain', { east: 80, north: 90 }],
    ['town', { east: 223, north: 180 }],
  ]);
  assert.equal(worksets.completeWhenTargetReady('mountain', false), undefined);
  assert.deepEqual([...worksets.activeDomains('mountain')].sort(), ['mountain', 'town']);
  assert.equal(worksets.completeWhenTargetReady('town', true), undefined, 'a different domain cannot retire the source');

  assert.deepEqual(worksets.completeWhenTargetReady('mountain', true), {
    sourceDomain: 'town', sourceFoot: { east: 223, north: 180 }, targetDomain: 'mountain',
  });
  assert.deepEqual([...worksets.activeDomains('mountain')], ['mountain']);
});

test('rejects duplicate, same-domain and invalid-foot transitions without losing the live source', () => {
  const worksets = new DomainTransitionWorksets();
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 1, north: 2 }, targetDomain: 'mountain' }), true);
  assert.equal(worksets.accept({ sourceDomain: 'mountain', sourceFoot: { east: 3, north: 4 }, targetDomain: 'sky' }), false);
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 1, north: 2 }, targetDomain: 'town' }), false);
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: NaN, north: 2 }, targetDomain: 'sky' }), false);
  assert.deepEqual([...worksets.activeDomains('mountain')].sort(), ['mountain', 'town']);
  assert.deepEqual([...worksets.activeDomains('sky')], ['sky'], 'an unrelated domain cannot inherit the transition source');
});

test('speculative prepare is copy-only, cancellable and cleared by accept', () => {
  const worksets = new DomainTransitionWorksets();
  const preflight = { targetDomain: 'sky', targetFoot: { east: 12, north: 34, frameId: 'island' } };
  assert.equal(worksets.prepareTarget('town', preflight), true);
  assert.deepEqual(worksets.preparedTarget, preflight);
  preflight.targetFoot.east = 99;
  assert.equal(worksets.preparedTarget?.targetFoot.east, 12, 'prepared foot must be copied');
  assert.deepEqual([...worksets.activeDomains('town')].sort(), ['sky', 'town']);
  assert.equal(worksets.prepareTarget('town', { targetDomain: 'mountain', targetFoot: { east: 1, north: 2 } }), false,
    'only one speculative target may exist');
  assert.equal(worksets.cancelPreparedTarget('mountain'), false);
  assert.equal(worksets.cancelPreparedTarget('sky'), true);
  assert.equal(worksets.preparedTarget, undefined);
  assert.deepEqual([...worksets.activeDomains('town')], ['town']);

  assert.equal(worksets.prepareTarget('town', preflight), true);
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 223, north: 180 }, targetDomain: 'sky' }), true);
  assert.equal(worksets.preparedTarget, undefined, 'an accepted target supersedes the speculative pose');
});

test('a disconnect/abort clears both the prepared target and the accepted source', () => {
  const worksets = new DomainTransitionWorksets();
  worksets.prepareTarget('town', { targetDomain: 'west', targetFoot: { east: 1, north: 2 } });
  assert.equal(worksets.clear(), undefined);
  assert.equal(worksets.preparedTarget, undefined);
  assert.deepEqual([...worksets.activeDomains('town')], ['town']);

  worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 5, north: 6 }, targetDomain: 'west' });
  worksets.clear();
  assert.equal(worksets.pending, undefined);
  assert.deepEqual([...worksets.activeDomains('west')], ['west'], 'no stale source survives an abort');
});

test('no source is pinned after target readiness commits the local workset', () => {
  const worksets = new DomainTransitionWorksets();
  assert.equal(worksets.accept({ sourceDomain: 'town', sourceFoot: { east: 7, north: 9 }, targetDomain: 'underground/mine' }), true);
  assert.ok(worksets.completeWhenTargetReady('underground/mine', true));
  assert.equal(worksets.pending, undefined);
  assert.deepEqual([...worksets.activeDomains('underground/mine')], ['underground/mine']);
  assert.deepEqual([...worksets.domainFeet('underground/mine', { east: 10, north: 12 })], [
    ['underground/mine', { east: 10, north: 12 }],
  ]);
});
