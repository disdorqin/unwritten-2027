import assert from 'node:assert/strict';
import test from 'node:test';
import { createSkyCityTransferAuthority, skyTransferEndpoints, type SkyTransferHost } from '../../src/shared/sky-city-transfer.js';
import { starportAssemblyParts, type StarportAssemblyState } from '../../src/shared/starport-assembly.js';
import { createSkyCityTransferWorldPolicy, createSkyCityTransferWorldPolicyFromHostFactory } from '../../tools/voxel-tavern/town-blockout/sky-city-transfer-policy.js';
import type { WorldDomainTransferRequest } from '../../tools/voxel-tavern/town-blockout/world-domain-transfer-router.js';

const summitFoot = { ...skyTransferEndpoints.summit, north: skyTransferEndpoints.summit.north - 1 };
const skyFoot = { ...skyTransferEndpoints.sky };
const skyLanding = { east: -10, north: -245, height: 800 };
const summitLanding = { east: 320, north: 650, height: 340 };

function fakeHost(initialDomain: 'summit' | 'sky' = 'summit', options: {
  endpoint?: boolean; completeAssembly?: boolean; key?: boolean; window?: boolean;
  landing?: typeof skyLanding; safe?: boolean;
} = {}) {
  let record = { revision: 7, domain: initialDomain };
  let commits = 0;
  const assembly: StarportAssemblyState | undefined = options.completeAssembly === false ? undefined : {
    revision: 1, carried: [], installed: [...starportAssemblyParts], ignited: true,
  };
  const host: SkyTransferHost = {
    read: () => record,
    pose: (_player, domain) => {
      if (options.endpoint === false) return { east: 0, north: 0, height: 0 };
      return domain === 'summit' ? summitFoot : skyFoot;
    },
    assembly: () => assembly,
    ignition: () => ({ keyOne: options.key !== false, layersOverlap: options.window !== false }),
    ready: () => true,
    landing: domain => domain === 'sky' ? options.landing ?? skyLanding : summitLanding,
    canStand: () => options.safe !== false,
    commit: async (_player, revision, next, landing, guard) => {
      if (record.revision !== revision || !guard()) return false;
      commits++;
      record = { ...next };
      assert.ok(Number.isFinite(landing.east));
      return true;
    },
  };
  return { host, get commits() { return commits; }, get record() { return record; } };
}

function request(sourceDomain: string, targetDomain: string, requestId = 'transfer-1'): WorldDomainTransferRequest {
  return { playerId: 'peer-1', requestId, sourceDomain, targetDomain, sourceRevision: 7,
    // Deliberately nonsense relative to the canonical host pose and landing.
    acceptedPose: { east: 999, north: 999, height: 999, yaw: 2.5 } };
}

test('closed by default; accepts only the two summit/sky directions when a factory is injected', async () => {
  const closed = createSkyCityTransferWorldPolicy();
  assert.equal(closed.accepts('summit', 'sky'), false);
  assert.deepEqual(await closed.resolve(request('summit', 'sky'), 'principal-1'), { kind: 'rejected', reason: 'locked' });

  const live = createSkyCityTransferWorldPolicy(() => createSkyCityTransferAuthority(fakeHost().host));
  assert.equal(live.accepts('summit', 'sky'), true);
  assert.equal(live.accepts('sky', 'summit'), true);
  assert.equal(live.accepts('town', 'sky'), false);
  assert.equal(live.accepts('summit', 'alien-red-landing'), false);
});

test('real authority checks summit endpoint, full assembly and authoritative landing', async () => {
  const rig = fakeHost();
  const authority = createSkyCityTransferAuthority(rig.host);
  const policy = createSkyCityTransferWorldPolicy(() => authority);
  const decision = await policy.resolve(request('summit', 'sky'), 'principal-1');
  assert.deepEqual(decision, { kind: 'accepted', targetDomain: 'sky', landing: { ...skyLanding, yaw: 0 } });
  assert.equal(rig.commits, 1);
  assert.equal(rig.record.domain, 'sky');

  const missingAssembly = createSkyCityTransferWorldPolicy(() => createSkyCityTransferAuthority(
    fakeHost('summit', { completeAssembly: false }).host));
  assert.deepEqual(await missingAssembly.resolve(request('summit', 'sky', 'bad-assembly'), 'principal-2'),
    { kind: 'rejected', reason: 'not-ignited' });
  const awayFromEndpoint = createSkyCityTransferWorldPolicy(() => createSkyCityTransferAuthority(
    fakeHost('summit', { endpoint: false }).host));
  assert.deepEqual(await awayFromEndpoint.resolve(request('summit', 'sky', 'bad-endpoint'), 'principal-3'),
    { kind: 'rejected', reason: 'out-of-reach' });
});

test('authority idempotency replays the same acceptance without a second commit', async () => {
  const rig = fakeHost();
  const authority = createSkyCityTransferAuthority(rig.host);
  const policy = createSkyCityTransferWorldPolicy(() => authority);
  const first = await policy.resolve(request('summit', 'sky', 'same-request-id'), 'principal-1');
  const replay = await policy.resolve(request('summit', 'sky', 'same-request-id'), 'principal-1');
  assert.deepEqual(replay, first);
  assert.equal(rig.commits, 1);

  const badStateRig = fakeHost('summit', { key: false });
  const badStatePolicy = createSkyCityTransferWorldPolicy(() => createSkyCityTransferAuthority(badStateRig.host));
  assert.deepEqual(await badStatePolicy.resolve(request('summit', 'sky', 'missing-key'), 'principal-2'),
    { kind: 'rejected', reason: 'missing-key' });
});

test('return uses sky source endpoint and authority-owned starport landing; factory is per principal', async () => {
  const rigs = new Map<string, ReturnType<typeof fakeHost>>();
  const policy = createSkyCityTransferWorldPolicyFromHostFactory(principal => {
    const rig = fakeHost('sky');
    rigs.set(principal, rig);
    return rig.host;
  });
  const decision = await policy.resolve(request('sky', 'summit', 'return-1'), 'principal-return');
  assert.deepEqual(decision, { kind: 'accepted', targetDomain: 'summit', landing: { ...summitLanding, yaw: 0 } });
  assert.equal(rigs.get('principal-return')?.record.domain, 'summit');
  assert.equal(rigs.get('principal-return')?.commits, 1);

  const wrongState = createSkyCityTransferWorldPolicy(() => createSkyCityTransferAuthority(fakeHost('summit').host));
  assert.deepEqual(await wrongState.resolve(request('sky', 'summit', 'wrong-source-state'), 'principal-wrong'),
    { kind: 'rejected', reason: 'wrong-domain' });
});
