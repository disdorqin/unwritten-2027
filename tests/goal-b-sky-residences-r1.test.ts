import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, Matrix4 } from 'three';
import { buildSkyCityDistrict, skyCityDistrictPlots } from '../tools/voxel-tavern/town-blockout/sky-city-district';
import { buildSkyCityIsland } from '../tools/voxel-tavern/town-blockout/sky-city-island';
import { buildGoalBSkyCityScene } from '../tools/voxel-tavern/town-blockout/goal-b-sky-city-scene';
import { skyCityRingLap } from '../tools/voxel-tavern/town-blockout/goal-b-sky-ring-route';

type Foot = { x: number; z: number };

function walkLine(blocked: (x: number, z: number, feet: number, radius: number) => boolean,
  from: Foot, to: Foot, radius = .28) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(1, Math.ceil(distance / .05));
  const path: Foot[] = [];
  for (let step = 0; step <= steps; step++) {
    const point = {
      x: from.x + (to.x - from.x) * step / steps,
      z: from.z + (to.z - from.z) * step / steps,
    };
    assert.equal(blocked(point.x, point.z, 0, radius), false,
      `blocked at ${point.x.toFixed(2)},${point.z.toFixed(2)}`);
    path.push(point);
  }
  return path;
}

test('GB11 keeps canon clinic and seed-store plots bound to the supplied island support', () => {
  const acceptedSupport = buildSkyCityDistrict(() => true);
  assert.ok(acceptedSupport.accepted.includes('医务室'));
  assert.ok(acceptedSupport.accepted.includes('种子库'));

  // Both service rooms have an open front portal at their existing fixed plot.
  walkLine(acceptedSupport.blocked, { x: 22, z: 19.2 }, { x: 22, z: 12.8 });
  walkLine(acceptedSupport.blocked, { x: 34, z: 11.2 }, { x: 34, z: 4.8 });
  assert.equal(acceptedSupport.blocked(26, 13, 0, .28), true, 'clinic outer wall remains a solid boundary');

  // If canonical support declines a building footprint, no candidate home is emitted there.
  const noSupport = buildSkyCityDistrict(() => false);
  assert.equal(noSupport.accepted.length, 0);
  assert.deepEqual(skyCityDistrictPlots.map(plot => plot.name).filter(name => noSupport.accepted.includes(name)), []);
});

test('GB11 ordinary residences complete the seven-unit cluster on actual island support', () => {
  const island = buildSkyCityIsland();
  const homes = skyCityDistrictPlots.filter(plot => plot.use === 'home');
  assert.equal(homes.length, 6);
  for (const home of homes) {
    for (let x = home.x - home.w / 2; x <= home.x + home.w / 2; x += .5) {
      for (let z = home.z - home.d / 2; z <= home.z + home.d / 2; z += .5) {
        assert.equal(island.supports(x, z, .28), true, `${home.name} footprint at ${x},${z}`);
      }
    }
  }
  island.group.clear();
});

test('GB07 every ordinary residence porch is reachable from the spring-road ring', () => {
  const candidate = buildGoalBSkyCityScene();
  candidate.update({ kind: 'city' }, 0);
  try {
    // Flood-fill the actual candidate foot/collision model at 0.5 m spacing;
    // this checks a traversable ground path rather than proximity or a mesh.
    const scale = .5;
    const key = (east: number, south: number) => `${Math.round(east / scale)},${Math.round(south / scale)}`;
    const queue: [number, number][] = [];
    const visited = new Set<string>();
    for (const [x, z] of skyCityRingLap()) {
      const east = Math.round(x / scale) * scale;
      const south = Math.round(z / scale) * scale;
      const at = candidate.site.toWorld({ x: east, y: 0, z: south });
      const id = key(east, south);
      if (!visited.has(id) && candidate.host.step(at, at.east, at.north)) {
        visited.add(id);
        queue.push([east, south]);
      }
    }
    const directions = [[scale, 0], [-scale, 0], [0, scale], [0, -scale]] as const;
    for (let index = 0; index < queue.length; index++) {
      const [east, south] = queue[index]!;
      const from = candidate.site.toWorld({ x: east, y: 0, z: south });
      for (const [de, ds] of directions) {
        const nextEast = east + de;
        const nextSouth = south + ds;
        const id = key(nextEast, nextSouth);
        if (visited.has(id) || Math.abs(nextEast) > 58 || Math.abs(nextSouth) > 58) continue;
        const next = candidate.site.toWorld({ x: nextEast, y: 0, z: nextSouth });
        if (!candidate.host.step(from, next.east, next.north)) continue;
        visited.add(id);
        queue.push([nextEast, nextSouth]);
      }
    }
    for (const home of skyCityDistrictPlots.filter(plot => plot.use === 'home')) {
      const porchEast = home.x;
      const porchSouth = home.z + home.d / 2 + 1;
      assert.ok(visited.has(key(porchEast, porchSouth)), `${home.name} porch joins the spring-road ring`);
    }
  } finally {
    candidate.dispose();
  }
});

test('GB11 ordinary residences stay shut while the three designated service interiors remain open', () => {
  const district = buildSkyCityDistrict(() => true);
  const residences = skyCityDistrictPlots.filter(plot => plot.use === 'home');
  assert.equal(residences.length, 6, 'six houses plus the existing observatory dormitory make seven residential units');
  assert.ok(district.accepted.includes('西一民居'));
  assert.ok(district.accepted.includes('南一民居'));

  for (const residence of residences) {
    const doorZ = residence.z + residence.d / 2 + .14;
    // Ordinary houses are present as real structures but remain shut; only the
    // observatory dormitory, clinic, and seed store are chapter interiors.
    walkLine(district.blocked,
      { x: residence.x, z: doorZ + .70 },
      { x: residence.x, z: doorZ + .44 });
    assert.equal(district.blocked(residence.x, doorZ, 0, .28), true,
      `${residence.name} has a visible, collision-backed closed door`);
    assert.equal(district.blocked(residence.x + residence.w / 2, residence.z, 0, .28), true,
      `${residence.name} keeps its masonry boundary solid`);
  }
});

test('GB11 clinic and seed-store interiors have supported two-way center aisles', () => {
  const island = buildSkyCityIsland();
  const district = buildSkyCityDistrict((x, z, radius) => island.supports(x, z, radius));
  try {
    for (const plot of skyCityDistrictPlots.filter(item => item.use === 'clinic' || item.use === 'seed')) {
      const entry = plot.z + plot.d / 2 + 1;
      const back = plot.z - plot.d / 2 + 1;
      const outward = walkLine(district.blocked, { x: plot.x, z: entry }, { x: plot.x, z: back });
      const returnPath = walkLine(district.blocked, { x: plot.x, z: back }, { x: plot.x, z: entry });
      assert.ok(outward.length > 100 && returnPath.length > 100, `${plot.name} traversal covers the full room depth`);

      // Flood-fill a 20 cm player-center grid from outside the front portal.
      // Every accepted node must have both collision clearance and true island
      // support; targets on both sides and at the rear prove rooms are not just
      // passable corridors with unreachable furniture zones.
      const step = .2;
      const start = { x: plot.x, z: plot.z + plot.d / 2 + .5 };
      const key = (x: number, z: number) => `${Math.round(x / step)},${Math.round(z / step)}`;
      const queue: Array<[number, number]> = [[start.x, start.z]];
      const reachable = new Set([key(start.x, start.z)]);
      const directions = [[step, 0], [-step, 0], [0, step], [0, -step]] as const;
      for (let index = 0; index < queue.length; index++) {
        const [x, z] = queue[index]!;
        for (const [dx, dz] of directions) {
          const nextX = x + dx;
          const nextZ = z + dz;
          const id = key(nextX, nextZ);
          if (reachable.has(id) || nextX < plot.x - plot.w / 2 + .35 || nextX > plot.x + plot.w / 2 - .35 ||
            nextZ < plot.z - plot.d / 2 + .35 || nextZ > plot.z + plot.d / 2 + .6) continue;
          if (district.blocked(nextX, nextZ, 0, .28) || !island.supports(nextX, nextZ, .28)) continue;
          reachable.add(id);
          queue.push([nextX, nextZ]);
        }
      }
      assert.ok(reachable.size > 500, `${plot.name} has a substantial connected walkable interior`);
      for (const [label, targetX, targetZ] of [
        ['left furnishing aisle', plot.x - 2, plot.z],
        ['right furnishing aisle', plot.x + 2, plot.z],
        ['rear interior', plot.x, plot.z - plot.d / 2 + .6],
      ] as const) assert.ok(reachable.has(key(targetX, targetZ)), `${plot.name} reaches ${label}`);
    }
  } finally {
    island.group.clear();
  }
});

test('GB11 greenhouse potting bench is a real detail with a supported bypass aisle', () => {
  const district = buildSkyCityDistrict(() => true);
  const greenhouse = skyCityDistrictPlots.find(plot => plot.use === 'glasshouse')!;
  const benchX = greenhouse.x;
  const benchZ = greenhouse.z - greenhouse.d / 2 + .82;

  // The bench body blocks its actual footprint; its blank seed-drawer pull
  // and two pots are represented by transformed instances, not sign text.
  assert.equal(district.blocked(benchX, benchZ, 0, .28), true);
  assert.equal(district.blocked(benchX - 1.2, benchZ, 0, .28), false);
  const instancePositions: number[][] = [];
  district.group.traverse(object => {
    if (!('isInstancedMesh' in object) || !object.isInstancedMesh) return;
    const mesh = object as unknown as InstancedMesh;
    for (let index = 0; index < mesh.count; index++) {
      const matrix = new Matrix4();
      mesh.getMatrixAt(index, matrix);
      instancePositions.push([matrix.elements[12]!, matrix.elements[13]!, matrix.elements[14]!]);
    }
  });
  for (const [x, y, z] of [
    [benchX, .45, benchZ], [benchX - .46, 1.01, benchZ - .08],
    [benchX + .49, 1.12, benchZ - .12],
  ]) {
    assert.ok(instancePositions.some(([px, py, pz]) =>
      Math.abs(px! - x!) < 1e-4 && Math.abs(py! - y!) < 1e-4 && Math.abs(pz! - z!) < 1e-4),
    `greenhouse work detail at ${x}, ${y}, ${z} exists`);
  }

  // A 5 cm normal-walk trace stays between the side planting beds and the
  // bench, reaching its rear service corner without cutting through props.
  const threshold = greenhouse.z + greenhouse.d / 2 + .8;
  walkLine(district.blocked, { x: benchX, z: threshold }, { x: benchX, z: greenhouse.z + 2.9 });
  walkLine(district.blocked, { x: benchX, z: greenhouse.z + 2.9 }, { x: benchX - 1.2, z: greenhouse.z + 2.9 });
  walkLine(district.blocked,
    { x: benchX - 1.2, z: greenhouse.z + 2.9 }, { x: benchX - 1.2, z: benchZ });
});
