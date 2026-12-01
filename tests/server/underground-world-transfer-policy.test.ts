import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultPresenceWorldDomains, worldFootToPresenceLocal } from '../../src/presence/world-domain-registry.js';
import { createUndergroundShaftTransferConnections, createUndergroundWorldTransferPolicy, findAcceptedUndergroundRamp, undergroundTransferConnections } from '../../tools/voxel-tavern/town-blockout/underground-world-transfer-policy.js';
import { createWorldDomainTransferRouter } from '../../tools/voxel-tavern/town-blockout/world-domain-transfer-router.js';

const lift = undergroundTransferConnections.find(link => link.id === 'mine1-to-mine2-lift')!;
const request = Object.freeze({ playerId: 'ephemeral-peer', requestId: 'underground-0001',
  sourceDomain: lift.fromDomain, sourceRevision: 8,
  acceptedPose: { ...lift.departure, yaw: 1.2 }, targetDomain: lift.toDomain });

test('underground links are exact canonical thresholds and keep the existing authority fail-closed', async () => {
  assert.equal(undergroundTransferConnections.length, 10);
  const policy = createUndergroundWorldTransferPolicy({ authorize: () => ({ accepted: false }), supports: () => true });
  assert.equal(policy.accepts(request.sourceDomain, request.targetDomain), true);
  assert.equal((await policy.resolve(request, 'principal-1')).kind, 'rejected');
});

test('underground transfer uses only an authorized principal receipt and a host-supported fixed landing', async () => {
  let authorized = 0;
  const policy = createUndergroundWorldTransferPolicy({
    authorize: (principal, link, candidate) => {
      authorized++;
      assert.equal(principal, 'account-42');
      assert.equal(link.id, lift.id);
      assert.equal(candidate.playerId, request.playerId);
      return { accepted: true };
    },
    supports: (domain, foot) => domain === lift.toDomain && foot.east === lift.landing.east &&
      foot.north === lift.landing.north && foot.height === lift.landing.height,
  });
  assert.deepEqual(await policy.resolve(request, 'account-42'), { kind: 'accepted', targetDomain: lift.toDomain,
    landing: { ...lift.landing, yaw: lift.yaw } });
  assert.equal(authorized, 1);
  assert.equal((await policy.resolve({ ...request, acceptedPose: { ...request.acceptedPose, east: request.acceptedPose.east + 4 } }, 'account-42')).kind, 'rejected');
  assert.equal(authorized, 1, 'wrong source foot never consults the gameplay grant');
});

test('unsupported receiver rolls back prepared server receipts and never transfers', async () => {
  let rolledBack = 0;
  const policy = createUndergroundWorldTransferPolicy({ authorize: () => ({ accepted: true, rollback: () => { rolledBack++; } }),
    supports: () => false });
  assert.deepEqual(await policy.resolve(request, 'account-42'), { kind: 'rejected', reason: 'unsafe-landing' });
  assert.equal(rolledBack, 1);
});

test('registered routes include both return links and reject duplicate/invalid supplemental links', async () => {
  assert.ok(undergroundTransferConnections.some(link => link.fromDomain==='underground/palace'&&link.toDomain.startsWith('underground/link/')));
  const ramps=undergroundTransferConnections.filter(link=>link.id.includes('ramp'));
  assert.equal(ramps.length,8);
  for(const ramp of ramps){
    assert.deepEqual(ramp.departure,ramp.landing,'only a shared physical socket may transfer');
    assert.ok(defaultPresenceWorldDomains.some(d=>d.id===ramp.fromDomain&&worldFootToPresenceLocal(d,ramp.departure)));
    assert.ok(defaultPresenceWorldDomains.some(d=>d.id===ramp.toDomain&&worldFootToPresenceLocal(d,ramp.landing)));
  }
  const policy=createUndergroundWorldTransferPolicy({authorize:()=>({accepted:true}),supports:()=>true});
  assert.equal(policy.accepts('underground/mine-2','underground/warrior-city'),false);
  assert.equal(policy.accepts('underground/warrior-city','underground/palace'),false);
  const enter=ramps.find(l=>l.id==='minus140-to-minus165/ramp-enter-start')!;
  const exit=ramps.find(l=>l.id==='minus140-to-minus165/ramp-exit-end')!;
  assert.equal((await policy.resolve({...request,sourceDomain:enter.toDomain,targetDomain:exit.toDomain,acceptedPose:{...enter.landing,yaw:0}},'principal')).kind,'rejected','cannot bypass walking the entire corridor');
  const link = undergroundTransferConnections[0]!;
  assert.throws(() => createUndergroundWorldTransferPolicy({ authorize: () => ({ accepted: true }), supports: () => true,
    extraConnections: [link] }), /Invalid or duplicate/);
});

test('shaft connection is derived from the mounted winch survey and includes a supported return endpoint', () => {
  const [down, up] = createUndergroundShaftTransferConnections({ east: -8, north: 4, height: -2 }, .5);
  assert.deepEqual([down?.fromDomain, down?.toDomain, down?.departure], ['west', 'underground/mine', { east: -8, north: 4, height: -2 }]);
  assert.deepEqual([up?.fromDomain, up?.toDomain, up?.landing], ['underground/mine', 'west', { east: -8, north: 4, height: -2 }]);
  assert.throws(() => createUndergroundShaftTransferConnections({ east: NaN, north: 0, height: 0 }, 0), /finite mounted/);
});

test('A adapter composes with B router and the registered Presence landing frame', async () => {
  const policy = createUndergroundWorldTransferPolicy({ authorize: (_principal, link) => ({ accepted: link.id === lift.id }),
    supports: (domainId, point) => {
      const domain = defaultPresenceWorldDomains.find(entry => entry.id === domainId);
      return !!domain && !!worldFootToPresenceLocal(domain, point);
    } });
  const router = createWorldDomainTransferRouter({ domains: defaultPresenceWorldDomains,
    principalForPeer: peer => peer === request.playerId ? 'stable-account' : undefined, policies: [policy] });
  assert.equal((await router(request)).kind, 'accepted');
  const denied = createWorldDomainTransferRouter({ domains: defaultPresenceWorldDomains,
    principalForPeer: () => undefined, policies: [policy] });
  assert.deepEqual(await denied(request), { kind: 'rejected', reason: 'locked' });
});

test('ramp action requires the local body and server-accepted foot at the same registered endpoint', () => {
  const ramp = undergroundTransferConnections.find(link => link.id === 'minus165-to-minus190/ramp-enter-start')!;
  const accepted = { domainId: ramp.fromDomain, ...ramp.departure };
  assert.equal(findAcceptedUndergroundRamp(accepted, ramp.departure), ramp);
  assert.equal(findAcceptedUndergroundRamp(accepted, { ...ramp.departure, north: ramp.departure.north + 1.1 }), undefined);
  assert.equal(findAcceptedUndergroundRamp({ ...accepted, east: accepted.east + .8 }, ramp.departure), undefined);
  assert.equal(findAcceptedUndergroundRamp({ ...accepted, domainId: 'underground/mine' }, ramp.departure), undefined);
  const lift = undergroundTransferConnections.find(link => link.id === 'mine1-to-mine2-lift')!;
  assert.equal(findAcceptedUndergroundRamp({ domainId: lift.fromDomain, ...lift.departure }, lift.departure), undefined);
});
