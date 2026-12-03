import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ShaderMaterial } from 'three';
import { Group, InstancedMesh, Matrix4, NearestFilter, SRGBColorSpace, Vector3, type BoxGeometry, type DataTexture,
  type Mesh, type MeshLambertMaterial, type MeshStandardMaterial } from 'three';
import { createSkyCityApproach, createSkyCityLanding } from '../tools/voxel-tavern/town-blockout/sky-city-approach';
import { mountSkyCityHost } from '../tools/voxel-tavern/town-blockout/sky-city-host';
import { createSkyCitySite } from '../tools/voxel-tavern/town-blockout/sky-city-site';
import { skyCityObservatory } from '../tools/voxel-tavern/town-blockout/sky-city-tower';
import { mountSkyCity, skyCityTier, type SkyCityFoot } from '../tools/voxel-tavern/town-blockout/sky-city';

test('valley has no island and the summit loads one low-detail mesh before the close flight view', () => {
  const layer = new Group();
  const city = mountSkyCity(layer);
  city.show(skyCityTier('ground', 0));
  assert.equal(layer.children.length, 0);
  city.show(skyCityTier('summit', 45));
  const silhouette = layer.children[0]!;
  const meshes: Mesh[] = [];
  silhouette.traverse(object => { if ((object as Mesh).isMesh) meshes.push(object as Mesh); });
  assert.equal(meshes.length, 1);
  assert.ok((meshes[0]!.geometry.index?.count ?? meshes[0]!.geometry.attributes.position!.count) / 3 < 2_000);
  city.update(11);
  assert.notEqual(silhouette.rotation.y, 0);
  city.show(skyCityTier('aircraft', 145));
  assert.equal(layer.children.length, 1);
  assert.notEqual(layer.children[0], silhouette);
  assert.equal(silhouette.parent, null);
  city.show('hidden');
  assert.equal(layer.children.length, 0);
  city.dispose();
});

test('the locked gate keeps its original dimensions and releases the pixel finish with the full model', () => {
  const city = mountSkyCity(new Group());
  city.show('full');
  const full = city.footModel()!;
  const gate = full.group.getObjectByName('sky-city-locked-gate')!;
  const slab = gate.getObjectByName('solid-door-surface') as Mesh<BoxGeometry, MeshLambertMaterial>;
  assert.ok(slab?.isMesh);
  const { width, height, depth } = slab.geometry.parameters;
  assert.deepEqual([width, height, depth], [2.64, 3.35, .30]);
  assert.equal(slab.position.y, height / 2);
  assert.ok(gate.getObjectByName('town-chronicle-ring'));
  assert.equal(full.obstructs(gate.position.x, gate.position.z, gate.position.y, .28), true);

  const map = slab.material.map as DataTexture;
  assert.ok(map?.isDataTexture);
  assert.equal(map.magFilter, NearestFilter);
  assert.equal(map.minFilter, NearestFilter);
  assert.equal(map.generateMipmaps, false);
  assert.equal(map.colorSpace, SRGBColorSpace);
  const uv = slab.geometry.getAttribute('uv');
  // BoxGeometry's last two faces are the full-width front and rear of the slab.
  for (const face of slab.geometry.groups.slice(4)) {
    const vertices = Array.from({ length: face.count }, (_, i) => slab.geometry.index!.getX(face.start + i));
    const u = vertices.map(index => uv.getX(index));
    const v = vertices.map(index => uv.getY(index));
    assert.ok(Math.abs((Math.max(...u) - Math.min(...u)) * map.image.width + 1 - width * 24) < 1);
    assert.ok(Math.abs((Math.max(...v) - Math.min(...v)) * map.image.height + 1 - height * 24) < 1);
  }

  let mapDisposals = 0;
  map.addEventListener('dispose', () => { mapDisposals++; });
  city.show('silhouette');
  city.show('full');
  assert.equal(city.footModel(), full);
  assert.equal(mapDisposals, 0);
  city.dispose();
  city.dispose();
  assert.equal(mapDisposals, 1);
});

test('GB12 dream presentation reuses the same city geometry and never changes walking or locked-gate collision', () => {
  const city = mountSkyCity(new Group());
  city.show('full');
  const full = city.footModel()!;
  const windows = full.group.getObjectByName('sky-city-dormitory-dream-windows')!;
  const lanterns = full.group.getObjectByName('sky-city-dream-street-lanterns')!;
  const petals = full.group.getObjectByName('sky-city-falling-petals-reserved')!;
  const petalBatch = full.group.getObjectByName('sky-city-dream-falling-petals') as InstancedMesh;
  const crown = full.group.getObjectByName('sky-city-crown-opening-axis')!;
  const crystal = full.group.getObjectByName('sky-city-stardust-crystal')!;
  const rootPulse = full.group.getObjectByName('sky-city-root-pulse')!;
  const crystalMaterials: Array<{ emissiveIntensity: number }> = [];
  crystal.traverse(object => { const mesh = object as Mesh; const material = mesh.material as unknown as { emissiveIntensity?: number };
    if (mesh.isMesh && typeof material.emissiveIntensity === 'number') crystalMaterials.push(material as { emissiveIntensity: number }); });
  const rootPulseMaterial = rootPulse.children.find(object => (object as Mesh).isMesh) as Mesh;
  const rootPulseEmissive = rootPulseMaterial.material as unknown as { emissiveIntensity: number };
  const guardianFlower = full.group.getObjectByName('sky-city-guardian-flower-hand')!;
  const waterfall = full.group.getObjectByName('four-water-curtains') as Mesh;
  const waterfallMaterial = waterfall.material as ShaderMaterial;
  const dish = full.group.getObjectByName('sky-city-dish-motion-axis')!;
  const gateRing = full.group.getObjectByName('sky-city-door-ring-state-trace') as Mesh;
  const residentEchoes = full.group.getObjectByName('sky-city-dream-resident-echoes')!;
  const indicators = full.group.getObjectByName('sky-city-observatory-indicator-row')!;
  const indicatorMaterial = (indicators.children[0] as Mesh).material as MeshStandardMaterial;
  assert.ok(windows && lanterns && petals);
  assert.equal(petalBatch?.isInstancedMesh, true);
  assert.equal(petalBatch.count, 18);
  assert.deepEqual(crown.scale.toArray(), [.69, .78, .69]);
  assert.equal(crystal.position.y, .18);
  assert.ok(crystalMaterials.length > 0);
  assert.equal(crystalMaterials[0]!.emissiveIntensity, .14);
  assert.ok(rootPulseMaterial?.isMesh && typeof rootPulseEmissive.emissiveIntensity === 'number');
  assert.equal(indicators.children.length, 5);
  assert.equal(indicatorMaterial.emissiveIntensity, 0, 'empty-city instruments start stopped and dark');
  assert.equal(dish.rotation.y, 0);
  assert.ok(gateRing?.isMesh);
  assert.equal(gateRing.rotation.z, 0);
  assert.equal((gateRing.material as MeshStandardMaterial).emissiveIntensity, .04);
  assert.equal(windows.visible, false);
  assert.equal(lanterns.visible, false);
  assert.equal(petals.visible, false);
  assert.ok(residentEchoes);
  assert.equal(residentEchoes.visible, false);
  assert.equal(residentEchoes.children.length, 3);
  assert.ok(guardianFlower);
  assert.ok(waterfall?.isMesh && waterfallMaterial?.isShaderMaterial);
  assert.equal(waterfallMaterial.uniforms.time?.value, 0);
  const flowerHome = guardianFlower.position.clone();
  const flowerHomeRotation = guardianFlower.rotation.clone();
  const echoHomes = residentEchoes.children.map(echo => echo.position.toArray());

  const geometrySignature = () => {
    const result: string[] = [];
    full.group.traverse(object => {
      const mesh = object as Mesh;
      if (mesh.isMesh) result.push(`${mesh.name}:${mesh.geometry.uuid}`);
    });
    return result.sort();
  };
  const collisionSignature = () => {
    const result: Array<string | number | boolean | undefined> = [];
    for (let x = -36; x <= 48; x += 3) for (let z = -36; z <= 48; z += 3) {
      result.push(full.floorAt(x, z), full.obstructs(x, z, 0, .28));
    }
    const [gateX, gateY, gateZ] = full.gate;
    result.push(full.obstructs(gateX, gateZ, gateY, .28));
    return result;
  };
  const geometryBefore = geometrySignature();
  const collisionBefore = collisionSignature();
  const petalTransform = () => {
    const matrix=new Matrix4();petalBatch.getMatrixAt(0,matrix);return matrix.toArray();
  };
  const petalBefore = petalTransform();
  try {
    for (let cycle = 0; cycle < 4; cycle++) {
      const emptyCityTime = 31 + cycle;
      full.update(emptyCityTime);
      assert.equal(waterfallMaterial.uniforms.time.value, emptyCityTime,
        'the cloud waterfall flows continuously in the empty city');
      full.dreamPresentation(true);
      const elapsed = 2.5 + cycle;
      full.update(elapsed);
      assert.equal(waterfallMaterial.uniforms.time.value, elapsed,
        'the waterfall keeps flowing without a dream-state reset');
      assert.equal(windows.visible, true);
      assert.equal(lanterns.visible, true);
      assert.equal(petals.visible, true);
      assert.deepEqual(crown.scale.toArray(), [1, 1, 1], 'the dream opens the existing tree canopy');
      assert.ok(Math.abs(crystal.rotation.y - elapsed * .36) < 1e-12);
      assert.ok(Math.abs(crystal.position.y - (.18 + Math.sin(elapsed * 1.07) * .15)) < 1e-12);
      assert.ok(Math.abs(crystalMaterials[0]!.emissiveIntensity - (.46 + Math.sin(elapsed * 1.5) * .14)) < 1e-12);
      assert.ok(Math.abs(rootPulseEmissive.emissiveIntensity - (.30 + Math.sin(elapsed * 1.5) * .15)) < 1e-12);
      assert.equal(residentEchoes.visible, true);
      assert.ok(residentEchoes.children.some((echo, index) =>
        echo.position.y !== echoHomes[index]![1]), 'the three named soul stations become present as dream-only echoes');
      assert.notDeepEqual(petalTransform(), petalBefore, 'the dream canopy has actual falling petal instances');
      assert.notDeepEqual(guardianFlower.position.toArray(), flowerHome.toArray(),
        'the stone guardian offers the flower during the dream');
      assert.ok(Math.abs(dish.rotation.y - elapsed * .12) < 1e-12, 'dream instruments rotate slowly');
      assert.ok(Math.abs(gateRing.rotation.z - elapsed * .14) < 1e-12, 'the locked gate trace rotates only as a presentation pattern');
      assert.equal((gateRing.material as MeshStandardMaterial).emissiveIntensity, .65,
        'the dream gate pattern brightens without granting access');
      assert.ok(Math.abs(indicatorMaterial.emissiveIntensity - (.45 + .2 * Math.sin(elapsed * 2))) < 1e-12,
        'dream instrument lamps pulse');
      assert.deepEqual(geometrySignature(), geometryBefore, 'presentation must reuse the built meshes');
      assert.deepEqual(collisionSignature(), collisionBefore, 'presentation must leave support and collision unchanged');
      full.dreamPresentation(false);
      assert.equal(residentEchoes.visible, false);
      assert.deepEqual(residentEchoes.children.map(echo => echo.position.toArray()), echoHomes);
      assert.deepEqual(guardianFlower.position.toArray(), flowerHome.toArray(), 'the empty-city statue returns to its still pose');
      assert.deepEqual(guardianFlower.rotation.toArray(), flowerHomeRotation.toArray());
      assert.equal(dish.rotation.y, 0);
      assert.equal(gateRing.rotation.z, 0);
      assert.equal((gateRing.material as MeshStandardMaterial).emissiveIntensity, .04);
      assert.equal(indicatorMaterial.emissiveIntensity, 0);
      assert.equal(windows.visible, false);
      assert.equal(lanterns.visible, false);
      assert.equal(petals.visible, false);
      assert.deepEqual(crown.scale.toArray(), [.69, .78, .69]);
      assert.equal(crystal.rotation.y, 0);
      assert.equal(crystal.position.y, .18);
      assert.equal(crystalMaterials[0]!.emissiveIntensity, .14);
      assert.equal(rootPulseEmissive.emissiveIntensity, .05);
      assert.deepEqual(geometrySignature(), geometryBefore);
      assert.deepEqual(collisionSignature(), collisionBefore);
    }
  } finally {
    city.dispose();
  }
});

test('the distant profile and full observatory share an identifiable roof signal dish', () => {
  const layer = new Group();
  const city = mountSkyCity(layer);
  const { z, dishPivot } = skyCityObservatory;

  function dishWidth(root: Group) {
    const span = { west: Infinity, east: -Infinity };
    root.traverse(object => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const points = mesh.geometry.getAttribute('position');
      for (let vertex = 0; vertex < points.count; vertex++) {
        if (points.getY(vertex) < dishPivot - .25 || Math.abs(points.getZ(vertex) - z) > 2) continue;
        span.west = Math.min(span.west, points.getX(vertex));
        span.east = Math.max(span.east, points.getX(vertex));
      }
    });
    return span.east - span.west;
  }

  city.show('silhouette');
  assert.ok(dishWidth(layer.children[0] as Group) > 2.5);
  city.show('full');
  const tower = city.footModel()?.group.getObjectByName('sky-city-observation-tower') as Group;
  assert.ok(dishWidth(tower) > 2.5);
  city.dispose();
});

test('a translated and turned site aligns the reveal silhouette, landing surface and locked gate', () => {
  const site = createSkyCitySite({ east: -318, north: 912, height: 785 }, .64);
  const layer = new Group();
  site.place(layer);
  const city = mountSkyCity(layer);
  const localNorth = site.toWorld({ x: 0, y: 0, z: -1 });
  const heading = Math.atan2(localNorth.east - site.origin.east, localNorth.north - site.origin.north);
  assert.ok(Math.abs(heading - site.yaw) < 1e-10);

  city.show('silhouette');
  city.update(11);
  const silhouette = layer.children[0]!;
  const sightline = silhouette.localToWorld(new Vector3(0, 3, 0));
  const sightTarget = site.toWorld({ x: silhouette.position.x, y: silhouette.position.y + 3, z: 0 });
  assert.ok(sightline.distanceTo(new Vector3(sightTarget.east, sightTarget.height, -sightTarget.north)) < 1e-9);

  city.show('full');
  const model = city.footModel()!;
  const landing = createSkyCityLanding(site, { islandFloorAt: model.floorAt, islandBlocked: model.obstructs });
  const localLane = new Vector3(-14, 0, 36);
  const lane = site.toWorld(localLane);
  assert.ok(model.group.localToWorld(localLane.clone()).distanceTo(new Vector3(lane.east, lane.height, -lane.north)) < 1e-9);
  const local = site.toLocal(lane);
  assert.ok(localLane.distanceTo(new Vector3(local.x, local.y, local.z)) < 1e-9);
  assert.ok(landing.onLane(lane));
  assert.deepEqual(landing.surfaceAt(lane.east, lane.north), { height: lane.height, kind: 'roof', slopeDegrees: 0, obstacleAhead: 0 });
  assert.equal(landing.canDisembark(lane), true);
  assert.equal(landing.canDisembark({ ...lane, height: lane.height - .01 }), true);
  assert.equal(landing.canDisembark({ ...lane, height: lane.height - 40 }), false);
  assert.equal(landing.canDisembark({ ...lane, height: lane.height + .1 }), false);
  assert.equal(landing.blocked(lane, .35), false);
  const offLane = site.toWorld({ x: -13, y: 0, z: -18 });
  assert.equal(landing.onLane(offLane), false);
  assert.equal(landing.canDisembark(offLane), false);
  assert.equal(landing.surfaceAt(offLane.east, offLane.north)?.obstacleAhead, 2);
  assert.equal(landing.surfaceAt(localLane.x, -localLane.z), undefined);

  const [x, y, z] = model.gate;
  const gate = site.toWorld({ x, y, z });
  assert.equal(landing.blocked(gate, .28), true);
  city.dispose();
});

test('the host only exposes the island in the accepted view and hands off a settled landing in world coordinates', () => {
  const scene = new Group();
  const site = createSkyCitySite({ east: -318, north: 912, height: 785 }, .64);
  const host = mountSkyCityHost(scene, site);
  const touchdown = site.toWorld({ x: -14, y: 0, z: 36 });
  const settled = { phase: 'landed', touchdown: 'roof', recovery: null, point: touchdown } as const;
  const fromBelow = { ...touchdown, height: touchdown.height - 1 };
  const feet = site.toWorld({ x: -14, y: 0, z: 35.95 });

  host.update({ kind: 'ground' }, 0);
  assert.equal(scene.children.length, 0);
  assert.equal(host.tier(), 'hidden');
  assert.equal(host.disembark(settled), undefined);
  host.update({ kind: 'summit' }, 1);
  const frame = scene.children[0]!;
  assert.equal(frame.children.length, 1);
  assert.equal(host.tier(), 'silhouette');
  assert.equal(host.surfaceAt(touchdown.east, touchdown.north, 0), undefined);
  host.update({ kind: 'aircraft', feet: touchdown }, 2);
  assert.equal(frame.children.length, 1);
  assert.equal(host.tier(), 'full');
  assert.equal(host.surfaceAt(touchdown.east, touchdown.north, 0), undefined);
  assert.equal(host.surfaceAt(touchdown.east, touchdown.north, 0, fromBelow.height), undefined);
  assert.equal(host.surfaceAt(touchdown.east, touchdown.north, 0, touchdown.height)?.height, 785);
  assert.equal(host.disembark({ ...settled, point: fromBelow }), undefined);
  assert.equal(host.disembark({ ...settled, phase: 'sliding' }), undefined);
  assert.equal(host.disembark({ ...settled, recovery: 'wall' }), undefined);
  assert.equal(host.step(touchdown, feet.east, feet.north), undefined);
  assert.deepEqual(host.disembark(settled), touchdown);
  host.update({ kind: 'city' }, 3);
  const next = host.step(touchdown, feet.east, feet.north)!;
  assert.ok(Math.hypot(next.east - feet.east, next.north - feet.north, next.height - feet.height) < 1e-9);
  const islandEdge = site.toWorld({ x: 0, y: 0, z: 68 });
  assert.equal(host.step(touchdown, islandEdge.east, islandEdge.north), undefined);
  host.update({ kind: 'ground' }, 4);
  assert.equal(scene.children.length, 0);
  assert.equal(host.surfaceAt(touchdown.east, touchdown.north, 0), undefined);
  host.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(host.surfaceAt(touchdown.east, touchdown.north, 0), undefined);
});

test('an actual glide lands on the city and its floors lead into the dormitory and up to a locked gate', t => {
  const city = mountSkyCity(new Group());
  city.show('full');
  const model = city.footModel()!;
  const unfinishedDrawer = model.group.getObjectByName('sky-city-unfinished-observation-drawer')!;
  assert.ok(unfinishedDrawer);
  assert.equal(unfinishedDrawer.children.length, 6, 'the dormitory has one partly drawn, empty chart-desk drawer');
  assert.deepEqual(unfinishedDrawer.userData, { visualOnly: true, interactive: false, text: '' });
  assert.equal(model.obstructs(-29.7, 18.36, 0, .28), true, 'the authored table footprint remains the only blocker');
  const aircraft = createSkyCityApproach({ islandFloorAt: model.floorAt, islandBlocked: model.obstructs });
  assert.equal(aircraft.launch(), true);
  let state = aircraft.snapshot();
  for (let i = 0; i < 1_800 && state.stage === 'flight'; i++) state = aircraft.advance(1 / 60);
  assert.equal(state.stage, 'walking');
  assert.equal(state.flight?.recovery, null);
  const spawn = { x: state.feet.east, y: 0, z: -state.feet.north };
  const [gx, gy, gz] = model.gate;

  function travel(foot: SkyCityFoot, route: readonly (readonly [number, number, number])[]) {
    for (const [x, y, z] of route) {
      const start = foot;
      const steps = Math.max(1, Math.ceil(Math.hypot(x - start.x, z - start.z) / .055));
      for (let step = 1; step <= steps; step++) {
        const east = start.x + (x - start.x) * step / steps;
        const south = start.z + (z - start.z) * step / steps;
        const next = model.step(foot, east, south);
        assert.ok(next, `blocked at ${east},${south} en route to ${x},${y},${z}`);
        foot = next;
      }
      assert.ok(Math.abs(foot.y - y) <= .31);
    }
    return foot;
  }

  const dorm = travel(spawn, model.dormRoute);
  const outside = travel(dorm, [...model.dormRoute].reverse());
  const gateApproach = travel(outside, [[-13, 0, -18], [0, 0, -24], ...model.towerRoute]);
  assert.equal(gateApproach.y, gy);
  assert.ok(Math.hypot(gateApproach.x - gx, gateApproach.z - gz) < 3);
  assert.equal(model.step(gateApproach, gx, gz), undefined);
  assert.equal(model.step(spawn, 0, 0), undefined);
  assert.equal(model.step(spawn, 0, 68), undefined);
  t.diagnostic(JSON.stringify({ flightSeconds: state.flight?.elapsed, spawn, gateApproach }));
  city.dispose();
});

test('a walking move cannot cross the crystal court or locked gate between clear endpoints', t => {
  const city = mountSkyCity(new Group());
  t.after(() => city.dispose());
  city.show('full');
  const model = city.footModel()!;
  const [gateX, gateY, gateZ] = model.gate;
  const paths = [
    [{ x: -8, y: 0, z: 0 }, { x: 8, y: 0, z: 0 }],
    [{ x: gateX - 2.5, y: gateY, z: gateZ }, { x: gateX + 2.5, y: gateY, z: gateZ }],
  ];
  for (const [start, end] of paths) {
    assert.deepEqual(model.step(start, start.x, start.z), start);
    assert.deepEqual(model.step(end, end.x, end.z), end);
    assert.equal(model.step(start, end.x, end.z), undefined);
    assert.equal(model.step(end, start.x, start.z), undefined);
  }
  const start = { x: 0, y: 0, z: 10 };
  assert.deepEqual(model.step(start, 0, 15), { x: 0, y: 0, z: 15 });
  assert.equal(model.step(start, Infinity, 15), undefined);
  assert.equal(model.step(start, Number.MAX_VALUE, 15), undefined);
});

test('flight below the translated island crosses the projected runway without touching down', t => {
  const site = createSkyCitySite({ east: 0, north: -100, height: 880 });
  const city = mountSkyCity(new Group());
  t.after(() => city.dispose());
  city.show('full');
  const model = city.footModel()!;
  const support = { islandFloorAt: model.floorAt, islandBlocked: model.obstructs };
  const landing = createSkyCityLanding(site, support);
  const aircraft = createSkyCityApproach({ site, ...support });
  assert.ok(aircraft.launch());

  let flight = aircraft.snapshot();
  for (let step = 0; step < 1800 && flight.stage === 'flight' && !landing.onLane(flight.feet); step++) {
    flight = aircraft.advance(1 / 60);
  }
  assert.ok(landing.onLane(flight.feet));
  assert.equal(landing.canDisembark(flight.feet), false);
  assert.equal(landing.surfaceAt(flight.feet.east, flight.feet.north)?.height, 880);
  assert.equal(flight.flight?.phase, 'airborne');
  assert.equal(flight.flight.touchdown, null);
  assert.equal(flight.flight.recovery, null);
  assert.ok(flight.feet.height < 800);
  t.diagnostic(JSON.stringify(flight.feet));
});

test('mounted runway landing can walk the signed west bypass to the tower and back to the wing notch', () => {
  const city=mountSkyCity(new Group());
  try {
    city.show('full');
    const model=city.footModel()!;
    let foot:SkyCityFoot={x:-13.97,y:0,z:29.15};
    const walk=(route:readonly (readonly [number,number])[])=>{
      for (const [x,z] of route) {
        const start=foot,n=Math.max(1,Math.ceil(Math.hypot(x-start.x,z-start.z)/.22));
        for(let i=1;i<=n;i++){
          const step=model.step(foot,start.x+(x-start.x)*i/n,start.z+(z-start.z)*i/n);
          assert.ok(step,'blocked on certified west bypass towards '+x+','+z);
          foot=step;
        }
      }
    };
    const tower=model.towerRoute.map(([x,,z])=>[x,z] as const);
    walk([[-14,-11],[0,-25],...tower]);
    assert.ok(Math.hypot(foot.x,foot.z+34.65)<.03);
    assert.ok(Math.abs(foot.y-13.8)<.03);
    walk([...tower].reverse()); walk([[0,-25],[-14,-11],[-14,29],[-14,62.7]]);
    assert.ok(Math.hypot(foot.x+14,foot.z-62.7)<.03);
    assert.ok(Math.abs(foot.y)<.03);
    const paving=model.group.getObjectsByProperty('name','spring-road-and-landing-lane');
    assert.equal(paving.length,1,'the route markings must reuse the single paving mesh');
  } finally {city.dispose();}
});
