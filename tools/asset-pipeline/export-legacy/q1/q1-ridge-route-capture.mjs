// Read actual legacy ridge geometry and its closed transport boundary.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { Group } from 'three';
import { createTerrainGrid, worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { createTownRailway } from '../../../voxel-tavern/town-blockout/town-railway.ts';
import { buildCraterRailExtension } from '../../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import { mountProductionRidge } from '../../../voxel-tavern/town-blockout/town-d-r30-production-ridge.ts';
import { productionCloudSeam, ridgeCloudHandoff } from '../../../voxel-tavern/town-blockout/town-d-r30-cloud-terrace.ts';

const output = 'assets-source/world-v4/legacy/q1/q1-ridge-route-capture.json';
const directory = 'tools/voxel-tavern/town-blockout/';
const sources = ['town-d-r30-production-ridge.ts', 'town-d-r30-front-ridge.ts', 'town-d-r30-cloud-terrace.ts',
  'town-d-r30-cable-facilities.ts', 'town-d-r30-road-furniture.ts', 'town-d-r30-rear-connector.ts'];
const grid = createTerrainGrid();
const owner = new Group();
const west = mountWestCraterRoad(worldBounds.depth, north => grid.groundHeightAt(0, north));
const railway = createTownRailway(grid, () => 0);
const branch = buildCraterRailExtension(grid, west, railway.route.points);
// Original default host, with the unaccepted rear preview disabled.
const ridge = mountProductionRidge(owner, grid, {loop: railway.route.points, branch: branch.samples});
try {
  const roads = ridge.roads.map((road, index) => {
    const points = road.route.map(({east, north, height, cum}) => ({east, north, height, distance: cum}));
    let sampleCount = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      assert.equal(ridge.allowsUphill(a, b), true);
      assert.equal(ridge.allowsUphill(b, a), true);
      const distance = Math.hypot(b.east - a.east, b.north - a.north);
      const steps = Math.max(1, Math.ceil(distance / .25));
      for (let j = 0; j <= steps; j++) {
        const east = a.east + (b.east - a.east) * j / steps;
        const north = a.north + (b.north - a.north) * j / steps;
        const height = ridge.field.heightAt(east, north);
        assert(Number.isFinite(height));
        assert.equal(ridge.blocked(east, north, height, .27), false);
        sampleCount++;
      }
    }
    const end = points.at(-1);
    return { index, points, sampleCount, directionChecks: ['forward', 'return'],
      terminal: ridge.roadTerminalAction(end.east, end.north, end.height) ?? null };
  });
  const entrance = [];
  for (let north = 346; north <= 351; north += .25) {
    const point = {east: 526, north, height: 26};
    assert.equal(ridge.blocked(point.east, point.north, point.height), false);
    entrance.push(point);
  }
  const barrier = {east: 526, north: 356.9, height: 26};
  assert.equal(ridge.blocked(barrier.east, barrier.north, barrier.height), true);
  assert.equal(ridge.transportReady, false);
  assert.equal(ridge.rearConnected, false);
  assert.equal(ridge.cloudSeam.domainReady, false);
  assert.equal(ridge.blocked(productionCloudSeam.east, productionCloudSeam.north, 347), true);
  const cloudPaths = [...ridgeCloudHandoff.lookouts, ridgeCloudHandoff.assemblyVisitor,
    ridgeCloudHandoff.runway.start, ridgeCloudHandoff.runway.end].map(goal => {
    const points = ridge.terrace.survey(ridgeCloudHandoff.terminal, goal, 1.2);
    assert(points.length > 1);
    for (const p of points) assert.equal(ridge.blocked(p.east, p.north, p.height), false);
    return {goal, points};
  });
  const result = { schemaVersion: 1, candidateOnly: true, mountAllowed: false,
    scope: 'Original default legacy geometry host. Route samples are geometry checks; no guest session or transport activation.',
    sources: Object.fromEntries(sources.map(name => [directory + name,
      execFileSync('git', ['hash-object', directory + name], {encoding: 'utf8'}).trim()])),
    roads, frontRoadHandoffs: ridge.frontRoadHandoffs, entrance, barrier, cloudPaths,
    state: {stationReady: ridge.stationReady, serviceExit: ridge.serviceExit, transportReady: ridge.transportReady,
      rearConnected: ridge.rearConnected, cloudPhysicalReady: ridge.cloudSeam.physicalReady, cloudDomainReady: ridge.cloudSeam.domainReady},
    pending: ['AB front operation install and actual round-trip ride', 'Accepted rear connection and summit domain seam',
      'Continuous terrain and all obstacle providers consumed by the 4.0 host', 'Full-body player traversal and return acceptance'],
  };
  if (process.argv.includes('--write')) writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  else assert.deepEqual(JSON.parse(JSON.stringify(result)), JSON.parse(readFileSync(output, 'utf8')));
  console.log(JSON.stringify({roads: roads.length, samples: roads.reduce((n, r) => n + r.sampleCount, 0), state: result.state}));
} finally {
  ridge.dispose();
}
