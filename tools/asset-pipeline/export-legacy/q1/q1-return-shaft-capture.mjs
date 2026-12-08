// Run from the Q1 checkout with node --import tsx. Default mode verifies the committed receipt.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Group } from 'three';
import { createTerrainGrid, worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { ar30SurfacePort } from '../../../voxel-tavern/town-blockout/town-a-r30-surface-port.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { buildCraterRailExtension } from '../../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import { mountUndergroundDomainHost } from '../../../voxel-tavern/town-blockout/underground-domain-host.ts';
import { createMountedPresenceWestWalk } from '../../../voxel-tavern/town-blockout/mounted-presence-west-walk.ts';

const output = 'assets-source/world-v4/legacy/q1/q1-return-shaft-route.json';
const blockout = 'tools/voxel-tavern/town-blockout/';
const owners = [
  blockout + 'town-c-r30-return-shaft-production.ts',
  blockout + 'town-c-r30-return-shaft-trial.ts',
  blockout + 'town-b-r30-return-headframe.ts',
  blockout + 'town-c-r30-return-relocation-candidate.ts',
  blockout + 'underground-domain-host.ts',
  blockout + 'underground-domain-scene.ts',
  blockout + 'mounted-presence-west-walk.ts',
  blockout + 'mounted-presence-underground.ts',
  'src/shared/underground-mine-layout.ts',
  'src/presence/underground-return-transport.ts',
];
const grid = createTerrainGrid();
const surface = ar30SurfacePort();
const road = mountWestCraterRoad(worldBounds.depth, n => grid.groundHeightAt(0, n), { unifiedStory: surface.story });
const rail = buildCraterRailExtension(grid, road);
const assembly = surface.attach(road, rail);
const parent = new Group();
parent.add(road.group, rail.group);
const westWalk = createMountedPresenceWestWalk({
  road, groups: [road.group, rail.group], assembly, groundAt: road.heightAt, readyAt: road.terrainReadyAt,
});
// The geometry owner reads no signed-in guest, live clock or transport grant.
const host = mountUndergroundDomainHost({ parent, road, returnShaftRide: { read: () => undefined, now: () => 0 } });
try {
  assert.equal(host.kind, 'ready');
  const shaft = host.returnShaft;
  assert.equal(typeof shaft?.foot, 'function', 'real mounted return shaft required');
  const anchors = {};
  for (const domainId of ['underground/mine', 'west']) {
    const { east, north, height } = shaft.foot(domainId);
    const point = { domainId, east, north, height };
    assert.ok([east, north, height].every(Number.isFinite));
    assert.equal(shaft.supportsDeparture(point), true, domainId + ' departure');
    const supportHeight = domainId === 'west' ? westWalk.floorAt(point) : host.passageAt(east, north)?.floor;
    assert.ok(Number.isFinite(supportHeight) && Math.abs(supportHeight - height) <= 0.035, domainId + ' support');
    if (domainId === 'west') assert.equal(shaft.blocksSurface(point, point), false);
    assert.equal(shaft.supportsDeparture({ ...point, height: height + 0.1 }), false);
    assert.equal(shaft.supportsDeparture({ ...point, east: east + 1 }), false);
    anchors[domainId] = { ...point, supportHeight };
  }
  const receipt = {
    schemaVersion: 1, semanticId: 'underground.returnShaft.depart', candidateOnly: true, mountAllowed: false,
    scope: 'isolated legacy geometry host, with production return-shaft owner and no player session',
    sources: Object.fromEntries(owners.map(path => [path, execFileSync('git', ['hash-object', path], {encoding:'utf8'}).trim()])),
    anchorProvider: 'mountProductionReturnShaft().foot(domainId)', anchors,
    legs: [
      { from: 'underground/mine', to: 'west' }, { from: 'west', to: 'underground/mine' },
    ],
    authority: {
      owner: 'createReturnShaftTransport', action: 'return-shaft', operation: 'depart',
      required: ['firstShaftPolicy.hasMineArrival', 'expectedRevision', 'supported departure and landing'],
      transfer: 'Only the owner of the ride at the source checkpoint may resolve arrival after travelMs.',
      travelMs: 25000, rejection: ['return-shaft-not-arrived', 'return-shaft-unsafe-landing'],
    },
    fallback: 'Missing host, shaft, supported dock, or accepted authority state keeps the transfer closed.',
    previousObservation: 'The frozen viewer diagnostic reads foot as an object. The production owner exposes a function.',
  };
  if (process.argv.includes('--write')) writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n');
  else assert.deepEqual(receipt, JSON.parse(readFileSync(output, 'utf8')));
  console.log(JSON.stringify(anchors));
} finally {
  if (host.kind === 'ready') host.mounted.dispose();
  assembly.dispose();
}

