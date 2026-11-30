import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, Matrix4 } from 'three';
import { buildSkyCityDistrict, skyCityDistrictPlots } from '../tools/voxel-tavern/town-blockout/sky-city-district';
import { buildSkyCityIsland } from '../tools/voxel-tavern/town-blockout/sky-city-island';
import { buildSkyCityBuildings } from '../tools/voxel-tavern/town-blockout/sky-city-buildings';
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

test('GB11 residential planters carry layered low-poly herb crowns instead of block hedges', () => {
  const district=buildSkyCityDistrict(()=>true);
  try{
    const plants=district.group.getObjectByName('sky-district-opaque-OctahedronGeometry') as InstancedMesh;
    assert.ok(plants?.isInstancedMesh,'house foliage uses the shared low-poly sprout batch');
    const positions=Array.from({length:plants.count},(_,index)=>{
      const matrix=new Matrix4();plants.getMatrixAt(index,matrix);
      return [matrix.elements[12]!,matrix.elements[13]!,matrix.elements[14]!];
    });
    const firstPlanter={x:30-(7/2-.48),z:27+6/2+1};
    const expected=[[0,.83,0],[ -.20,.72,-.08],[.20,.74,-.07],[-.10,.72,.14],[.12,.73,.13],[0,.70,-.17]] as const;
    for(const [dx,y,dz] of expected){
      assert.ok(positions.some(([x,py,z])=>Math.abs(x!-(firstPlanter.x+dx))<1e-4&&
        Math.abs(py!-y)<1e-4&&Math.abs(z!-(firstPlanter.z+dz))<1e-4),
      `the herb crown includes its authored leaf at ${dx},${y},${dz}`);
    }
    assert.equal(district.blocked(firstPlanter.x,firstPlanter.z,0,.28),true,'only the ceramic pot remains a solid');
  }finally{district.group.clear();}
});

test('GB11 observatory dormitory adds warm herb window boxes without changing its open approach', () => {
  const dormitory = buildSkyCityBuildings();
  try {
    const growth = dormitory.group.getObjectByName('Spring ivy and planter growth')!;
    const positions = (meshName: string) => {
      const mesh = growth.getObjectByName(meshName) as InstancedMesh;
      assert.ok(mesh?.isInstancedMesh, `${meshName} is batched living trim`);
      return Array.from({ length: mesh.count }, (_, index) => {
        const matrix = new Matrix4(); mesh.getMatrixAt(index, matrix);
        return [matrix.elements[12]!, matrix.elements[13]!, matrix.elements[14]!];
      });
    };
    const timberBoxes = positions('oakBoxGeometry');
    const greenSprigs = positions('leavesIcosahedronGeometry');
    const meadowSprigs = positions('springIcosahedronGeometry');
    for (const [z, outward] of [[6, -1], [20, 1]] as const) {
      for (const x of [-34.7, -30.3, -25.7, -21.3]) {
        assert.ok(timberBoxes.some(([px, py, pz]) => Math.abs(px! - x) < 1e-4 && Math.abs(py! - 1.05) < 1e-4 &&
          Math.abs(pz! - (z + outward * .48)) < 1e-4), `a timber herb box sits below the dormitory window at ${x},${z}`);
      }
    }
    assert.ok(greenSprigs.length >= 8 && meadowSprigs.length >= 4,
      'the eight boxes carry varied low-poly leaves rather than empty timber shells');

    // Preserve the canonical east-side dormitory entry and its existing
    // collision contract; the new exterior detail adds no blocker volumes.
    walkLine(dormitory.blocked, { x: -13, z: 12 }, { x: -26, z: 12 });
    walkLine(dormitory.blocked, { x: -26, z: 12 }, { x: -13, z: 12 });
    assert.equal(dormitory.blocked(-19.5, 12, 0, .28), false, 'the east doorway remains open');
    assert.equal(dormitory.blocked(-18.7, 8, 0, .28), true, 'the neighboring east wall remains solid');
  } finally {
    const geometries = new Set<object>();
    const materials = new Set<object>();
    dormitory.group.traverse(object => {
      const mesh = object as {
        geometry?: object & { dispose?: () => void };
        material?: object & { dispose?: () => void } | Array<object & { dispose?: () => void }>;
      };
      if (mesh.geometry && !geometries.has(mesh.geometry)) {
        geometries.add(mesh.geometry); mesh.geometry.dispose?.();
      }
      for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
        if (materials.has(material)) continue;
        materials.add(material); material.dispose?.();
      }
    });
  }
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

test('GB11 clinic wash station is visual-only and preserves the supported doorway route', () => {
  const island = buildSkyCityIsland();
  const district = buildSkyCityDistrict((x, z, radius) => island.supports(x, z, radius));
  try {
    const transforms = (meshName: string) => {
      const mesh = district.group.getObjectByName(meshName) as InstancedMesh;
      assert.ok(mesh?.isInstancedMesh, `${meshName} is present as a batched clinic detail`);
      return Array.from({ length: mesh.count }, (_, index) => {
        const matrix = new Matrix4(); mesh.getMatrixAt(index, matrix);
        return [matrix.elements[12]!, matrix.elements[13]!, matrix.elements[14]!];
      });
    };
    const hasPosition = (meshName: string, expected: readonly [number, number, number]) =>
      transforms(meshName).some(([x, y, z]) => Math.abs(x! - expected[0]) < 1e-4 &&
        Math.abs(y! - expected[1]) < 1e-4 && Math.abs(z! - expected[2]) < 1e-4);
    assert.ok(hasPosition('sky-district-opaque-CylinderGeometry', [25, 1.14, 14.05]), 'the enamel basin sits on the existing clinic counter');
    assert.ok(hasPosition('sky-district-translucent-CylinderGeometry', [25, 1.218, 14.05]), 'a shallow water surface reads inside the basin');
    assert.ok(hasPosition('sky-district-opaque-BoxGeometry', [24.72, 1.12, 14.22]), 'folded linen sits beside the basin');
    assert.ok(hasPosition('sky-district-opaque-BoxGeometry', [24.7, 1.17, 13.83]), 'a small soap block completes the wash station');

    // The service-room center aisle remains supported and clear in both
    // directions; the counter is still the only collision envelope below the
    // newly detailed visual station.
    const entry = { x: 22, z: 17.5 }, back = { x: 22, z: 10 };
    for (const path of [walkLine(district.blocked, entry, back), walkLine(district.blocked, back, entry)]) {
      for (const point of path) assert.equal(island.supports(point.x, point.z, .28), true,
        `clinic route support remains beneath ${point.x.toFixed(2)},${point.z.toFixed(2)}`);
    }
    assert.equal(district.blocked(25, 13.85, 0, .28), true, 'the existing counter remains solid under the visual items');
    assert.equal(district.blocked(22, 13, 0, .28), false, 'the center aisle remains unobstructed');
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

test('GB11 greenhouse crop beds use layered leaf geometry rather than solid hedge blocks',()=>{
  const district=buildSkyCityDistrict(()=>true);
  try{
    const types=['ConeGeometry','OctahedronGeometry','SphereGeometry'] as const;
    const plants=types.flatMap(type=>{
      const batch=district.group.getObjectByName('sky-district-opaque-'+type) as InstancedMesh;
      assert.ok(batch?.isInstancedMesh,'greenhouse plants share the '+type+' batch');
      return Array.from({length:batch.count},(_,index)=>{
        const matrix=new Matrix4();batch.getMatrixAt(index,matrix);
        return {type,x:matrix.elements[12]!,y:matrix.elements[13]!,z:matrix.elements[14]!};
      });
    });
    for(const side of [-1,1])for(let i=0;i<6;i++){
      const x=39+side*2.7,z=-27-8/2+1.4+i*.83,height=[.58,1.02,.72,1.18,.64,.90][i]!;
      const expected=[{type:types[i%3],x,y:.91+height/2,z},
        ...Array.from({length:3},(_,j)=>({type:types[(i+j)%3],x:x+(j-1)*.19+((i+j)%2)*.045,y:.91+height*.68+j*.035,z:z+.12}))];
      for(const point of expected)assert.ok(plants.some(p=>p.type===point.type&&Math.abs(p.x-point.x)<1e-4&&Math.abs(p.y-point.y)<1e-4&&Math.abs(p.z-point.z)<1e-4),
        'correct shared plant geometry and position: '+JSON.stringify(point));
    }
    assert.equal(district.blocked(39,-24.1,0,.28),false,'the greenhouse center aisle stays clear between the planted beds');
  }finally{district.group.clear();}
});
