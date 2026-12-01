import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorldDomainFootClient } from '../tools/voxel-tavern/town-blockout/world-domain-foot-client.ts';

test('accepted transfer seeds the domain foot and only increasing matching server versions replace it', () => {
  const client = createWorldDomainFootClient((domain, foot) => domain === 'alien-red-landing' && foot.east >= 1024 && foot.east <= 1536);
  assert.equal(client.seed('alien-red-landing', 2, { east: 1088, north: -400, height: 260, yaw: .25 }), true);
  const first = { type: 'world-domain-foot', domain: 'alien-red-landing', revision: 2, version: 1,
    foot: { east: 1090, north: -399, height: 260, yaw: .5 } } as const;
  assert.equal(client.receive(first), true);
  assert.deepEqual(client.current(), { domainId: 'alien-red-landing', revision: 2, version: 1, ...first.foot });
  assert.equal(client.receive(first), false, 'duplicate server version is ignored');
  assert.equal(client.receive({ ...first, version: 3, domain: 'town' }), false, 'another domain cannot overwrite it');
  assert.equal(client.receive({ ...first, version: 4, foot: { ...first.foot, east: 900 } }), false, 'out-of-registration foot is ignored');
  assert.equal(client.receive({ ...first, revision: 3, version: 5 }), false, 'stale revision is ignored');
  assert.equal(client.current()?.version, 1);
});

test('server foot state releases on disconnect and rejects malformed snapshots', () => {
  const client = createWorldDomainFootClient(() => true);
  assert.equal(client.seed('weiyang-hub', 4, { east: 1, north: 2, height: 3, yaw: 0 }), true);
  assert.equal(client.receive({ type: 'world-domain-foot', domain: 'weiyang-hub', revision: 4, version: 1,
    foot: { east: NaN, north: 2, height: 3, yaw: 0 } }), false);
  client.clear();
  assert.equal(client.current(), undefined);
  assert.equal(client.receive({ type: 'world-domain-foot', domain: 'weiyang-hub', revision: 4, version: 2,
    foot: { east: 1, north: 2, height: 3, yaw: 0 } }), false, 'updates after transport loss do not remount state');
});
