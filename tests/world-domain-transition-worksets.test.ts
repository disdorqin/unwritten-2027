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
