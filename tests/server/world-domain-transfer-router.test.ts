import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultPresenceWorldDomains } from '../../src/presence/world-domain-registry.js';
import { createWorldDomainTransferRouter } from '../../tools/voxel-tavern/town-blockout/world-domain-transfer-router.js';

const request = Object.freeze({ playerId: 'ephemeral-peer-7', requestId: 'request-00000001',
  sourceDomain: 'weiyang-hub', sourceRevision: 4,
  acceptedPose: { east: 48, north: 48, height: 0, yaw: 0 }, targetDomain: 'alien-red-landing' });

test('router defaults to locked without stable identity and an existing policy', async () => {
  let calls = 0;
  const resolve = createWorldDomainTransferRouter({ domains: defaultPresenceWorldDomains,
    principalForPeer: () => undefined,
    policies: [{ accepts: () => true, resolve: () => { calls++; return { kind: 'rejected', reason: 'x' }; } }],
  });
  assert.deepEqual(await resolve(request), { kind: 'rejected', reason: 'locked' });
  assert.equal(calls, 0);
  const noPolicy = createWorldDomainTransferRouter({ domains: defaultPresenceWorldDomains,
    principalForPeer: () => 'account-42', policies: [] });
  assert.deepEqual(await noPolicy(request), { kind: 'rejected', reason: 'locked' });
});

test('router passes only accepted server pose to a unique registered policy and leaves commit to presence', async () => {
  let seen: unknown;
  const resolve = createWorldDomainTransferRouter({ domains: defaultPresenceWorldDomains,
    principalForPeer: peer => peer === request.playerId ? 'account-42' : undefined,
    policies: [{
      accepts: (source, target) => source === 'weiyang-hub' && target === 'alien-red-landing',
      resolve: (candidate, principal) => {
        seen = { candidate, principal };
        return { kind: 'accepted', targetDomain: candidate.targetDomain,
          landing: { east: 64, north: 64, height: 3, yaw: Math.PI / 2 } };
      },
    }],
  });
  assert.deepEqual(await resolve(request), { kind: 'accepted', targetDomain: 'alien-red-landing',
    landing: { east: 64, north: 64, height: 3, yaw: Math.PI / 2 } });
  assert.deepEqual(seen, { candidate: request, principal: 'account-42' });
});

test('unregistered or unsafe landing releases prepared resources and never returns acceptance', async () => {
  let rolledBack = 0;
  const resolve = createWorldDomainTransferRouter({ domains: defaultPresenceWorldDomains,
    principalForPeer: () => 'account-42',
    policies: [{ accepts: () => true, resolve: candidate => ({ kind: 'accepted',
      targetDomain: candidate.targetDomain, landing: { east: 512.01, north: 64, height: 3, yaw: 0 },
      rollback: () => { rolledBack++; },
    }) }],
  });
  assert.deepEqual(await resolve(request), { kind: 'rejected', reason: 'unsafe-landing' });
  assert.equal(rolledBack, 1);
});

test('router rejects ambiguous policies rather than picking a permissive handler', async () => {
  const policy = { accepts: () => true, resolve: () => ({ kind: 'rejected', reason: 'locked' } as const) };
  const resolve = createWorldDomainTransferRouter({ domains: defaultPresenceWorldDomains,
    principalForPeer: () => 'account-42', policies: [policy, policy] });
  assert.deepEqual(await resolve(request), { kind: 'rejected', reason: 'ambiguous-policy' });
});

