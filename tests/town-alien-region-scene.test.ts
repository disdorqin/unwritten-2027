import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GOAL_A_DOMAINS } from '../tools/voxel-tavern/town-blockout/alien-world/core/goal-a-domains';
import { isBodyBlocked } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/collision';
import { createGoalARegionScene, supportAtRegion } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-region';
import {blocked} from '../tools/voxel-tavern/town-blockout/alien-world/core/terrain-handoff';
import { createGoalADomainHost } from '../tools/voxel-tavern/town-blockout/alien-world/geometry/goal-a-domain-host';

test('GA21-24: each frozen Goal-A domain builds a 512m terrain/POI scene and returns cleanly', () => {
  for (const domain of GOAL_A_DOMAINS) {
    const scene = createGoalARegionScene(domain, 8);
    assert.equal(scene.root.name, domain.id);
    assert.equal(scene.terrain.length, 64, 'visual surface covers all 8×8 chunks');
    assert.equal(scene.supportChunks.length, 64, 'near support is ready even when display LOD is medium');
    assert.equal(scene.transferAnchors.length, 2);
    assert.ok(scene.root.children.some(({ name }) => name === 'protected-walkable-route'));
    assert.ok(scene.colliders.length > 0);
    for (const anchor of [domain.entry, domain.return]) {
      const support = supportAtRegion(scene, anchor.east, anchor.north);
      assert.ok(support, `${domain.id}/${anchor.id} has real near support`);
      assert.ok(Number.isFinite(support.height));
    }
    for (let segment = 0; segment + 1 < domain.route.length; segment++) {
      const from = domain.route[segment]!, to = domain.route[segment + 1]!;
      const distance = Math.hypot(to.east - from.east, to.north - from.north);
      const steps = Math.max(1, Math.ceil(distance / 0.5));
      let previousHeight: number | undefined;
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const east = from.east + (to.east - from.east) * t;
        const north = from.north + (to.north - from.north) * t;
        const support = supportAtRegion(scene, east, north);
        assert.ok(support, `${domain.id}/route ${segment} has continuous support at ${east.toFixed(2)}/${north.toFixed(2)}`);
        if (previousHeight !== undefined) {
          assert.ok(Math.abs(support.height - previousHeight) <= 0.82,
            `${domain.id}/route ${segment} exceeds the 0.82m first-person step at ${east.toFixed(2)}/${north.toFixed(2)}`);
        }
        previousHeight = support.height;
        assert.equal(isBodyBlocked(scene.colliders, east, support.height, -north), false,
          `${domain.id}/route ${segment} intersects a POI blocker at ${east.toFixed(2)}/${north.toFixed(2)}`);
      }
    }
    if (domain.id === 'alien-red-landing') {
      const station = domain.pois.find(({ id }) => id === 'landing-station')!;
      const floor = supportAtRegion(scene, station.east, station.north);
      assert.ok(floor);
      assert.equal(floor.height, scene.sampler.sample(station.east, station.north).height + 1,
        'world support follows the raised, real interior floor mesh');
      const doorwayNorth = 96 - 8.9;
      const doorway = supportAtRegion(scene, 80, doorwayNorth);
      assert.ok(doorway);
      assert.equal(isBodyBlocked(scene.colliders, 80, doorway.height, -doorwayNorth), false,
        'world-space player body can pass through the actual open station threshold');
    }
    if (domain.id === 'alien-signal-relay') {
      scene.root.updateMatrixWorld(true);
      const crater = scene.root.getObjectByName('goal-a:silent-signal:impact-crater');
      assert.ok(crater);
      const bowl = crater.children.find((child): child is THREE.Mesh => (child as THREE.Mesh).isMesh === true);
      assert.ok(bowl);
      assert.equal(bowl.visible, false,
        'the canonical terrain already contains this crater; a differently triangulated overlay would z-fight');
      for (const [east, north] of [[200, 210], [230, 240], [160, 210], [300, 240]] as const) {
        const support = supportAtRegion(scene, east, north);
        assert.ok(support);
        assert.ok(Math.abs(support.height - scene.sampler.sample(east, north).height) < 1e-5,
          `canonical support at ${east}/${north} matches the crater terrain sampler`);
      }
      const station = domain.pois.find(({ id }) => id === 'signal-relay-station')!;
      const doorwayNorth = station.north + 5.2;
      const doorway = supportAtRegion(scene, station.east, doorwayNorth);
      assert.ok(doorway);
      assert.equal(isBodyBlocked(scene.colliders, station.east, doorway.height, -doorwayNorth), false,
        'oriented hex walls leave the actual relay doorway clear');
      assert.equal(isBodyBlocked(scene.colliders, station.east + 1.5, doorway.height, -(station.north + 4.42)), true,
        'the adjacent oriented wall blocks the body');
    }
    assert.equal(supportAtRegion(scene, 512.01, 256), undefined, 'there is no wire/support beyond domain boundary');
    assert.ok(supportAtRegion(scene, 512, 512), 'last closed domain edge retains support from the final chunk');
    scene.dispose();
    assert.equal(scene.isDisposed(), true);
    assert.equal(scene.root.children.length, 0);
  }
});

test('GA25: all frozen routes including both observatory stair directions obey ordinary 0.32m step limit',()=>{
 for(const d of GOAL_A_DOMAINS){
  const scene=createGoalARegionScene(d,8);
  try{
   let foot={east:d.entry.east,north:d.entry.north,height:supportAtRegion(scene,d.entry.east,d.entry.north)!.height};
   let metres=0,steps=0;
   for(const target of d.route.slice(1)){
    const start=foot,length=Math.hypot(target.east-start.east,target.north-start.north),count=Math.ceil(length/.08);
    for(let i=1;i<=count;i++){
     const east=start.east+(target.east-start.east)*i/count,north=start.north+(target.north-start.north)*i/count;
     const support=supportAtRegion(scene,east,north,{footHeight:foot.height,maxRise:.32,maxDrop:.82});
     assert.ok(support,`${d.id} no reachable support at ${east}/${north}`);
     const next={east,north,height:support.height};
     assert.equal(blocked(scene.colliders,next,.32,1.7,true,.32),false,`${d.id} ordinary capsule blocked at ${east}/${north}`);
     metres+=Math.hypot(east-foot.east,north-foot.north);steps++;foot=next;
    }
   }
   assert.ok(Math.hypot(foot.east-d.return.east,foot.north-d.return.north)<1e-8);
   console.log(d.id,'canonical support sweep',metres.toFixed(3),'m',steps,'steps (not browser input)');
  }finally{scene.dispose()}
 }
});
test('GA21-25: aborted region construction cleans partial scene inputs', () => {
  const abort = new AbortController();
  abort.abort(new Error('cancel scene build'));
  assert.throws(() => createGoalARegionScene(GOAL_A_DOMAINS[0], 2, abort.signal), /cancel scene build/);
});

test('GA26 repeated domain/LOD stress fixture preserves local terrain under rotation and releases each scene', () => {
  const sequence = [0, 1, 2, 3, 1, 0] as const;
  const lods = [2, 8, 32, 2, 8, 32] as const;
  let previousDomain = '';
  let switches = 0;
  let peakObjects = 0;
  for (let cycle = 0; cycle < sequence.length; cycle++) {
    const domain = GOAL_A_DOMAINS[sequence[cycle]!]!;
    if (previousDomain && previousDomain !== domain.id) switches++;
    previousDomain = domain.id;
    const scene = createGoalARegionScene(domain, lods[cycle]!);
    try {
      assert.equal(scene.terrain.length, 64);
      assert.equal(scene.supportChunks.length, 64);
      const mounted = [...scene.root.children];
      const points = [
        [63.9, 63.9], [64, 64], [64.1, 64.1], [255.9, 256],
        [256.1, 255.9], [511.9, 511.9],
      ] as const;
      const canonical = points.map(([east, north]) => scene.sampler.sample(east, north).height);
      for (const yaw of [0, Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2]) {
        scene.root.rotation.y = yaw;
        scene.root.updateMatrixWorld(true);
        assert.deepEqual(scene.root.children, mounted, 'rotation changes transforms only; it does not rebuild terrain/POI assets');
        assert.deepEqual(points.map(([east, north]) => scene.sampler.sample(east, north).height), canonical,
          'terrain sampling remains in stable domain-local coordinates under presentation rotation');
      }
      for (const anchor of [domain.entry, domain.return]) assert.ok(supportAtRegion(scene, anchor.east, anchor.north));
      let objects = 0, vertices = 0;
      scene.root.traverse((object) => {
        objects++;
        const mesh = object as THREE.Mesh;
        if (mesh.geometry?.attributes?.position) vertices += mesh.geometry.attributes.position.count;
      });
      assert.ok(objects > 0 && vertices > 0);
      peakObjects = Math.max(peakObjects, objects);
    } finally {
      scene.dispose();
      scene.dispose();
    }
    assert.equal(scene.isDisposed(), true);
    assert.equal(scene.root.children.length, 0, 'domain teardown releases all mounted scene children');
    assert.equal(supportAtRegion(scene, domain.entry.east, domain.entry.north), undefined,
      'disposed terrain cannot leak stale movement support into the next domain');
  }
  assert.ok(switches >= 4, 'fixture crosses domain ownership repeatedly in both directions');
  assert.ok(Number.isFinite(peakObjects) && peakObjects > 0, 'recorded mounted-object high-water mark is finite');
});

test('GA25 local domain host prepares, reports legal return anchors, recovers failed switches, and disposes', () => {
  const host = createGoalADomainHost(8);
  assert.equal(host.getState(), 'idle');
  assert.equal(host.returnAt(0, 0, 0).status, 'not-ready');
  const first = host.prepare('alien-red-landing');
  assert.equal(first.status, 'ready');
  if (first.status !== 'ready') return;
  assert.equal(first.info.terrainRevision, 'ga21-terrain-v1');
  assert.equal(first.info.visualChunks, 64);
  assert.equal(first.info.supportChunks, 64);
  assert.equal(host.ready()?.domainId, 'alien-red-landing');
  const landing = first.info.return;
  const accepted = host.returnAt(landing.east, landing.north, landing.height);
  assert.equal(accepted.status, 'candidate-return');
  if (accepted.status === 'candidate-return') assert.equal(accepted.anchorId, 'return');
  assert.equal(host.returnAt(landing.east + 20, landing.north, landing.height).status, 'not-at-return');
  assert.equal(host.returnAt(landing.east, landing.north, landing.height + 8).status, 'not-at-return');
  assert.equal(host.returnAt(landing.east,landing.north,landing.height+.4).status,'not-at-return');
  assert.equal(host.returnAt(landing.east+5,landing.north,landing.height,100).status,'not-at-return');

  const badSwitch = host.prepare('unknown-domain');
  assert.equal(badSwitch.status, 'failed');
  assert.equal(host.getState(), 'ready');
  assert.equal(host.ready()?.domainId, 'alien-red-landing', 'a failed candidate switch preserves the current ready host');
  const abort = new AbortController(); abort.abort(new Error('fixture abort'));
  const abortedSwitch = host.prepare('alien-signal-relay', 8, abort.signal);
  assert.equal(abortedSwitch.status, 'failed');
  assert.equal(host.ready()?.domainId, 'alien-red-landing');

  const second = host.prepare('alien-signal-relay');
  assert.equal(second.status, 'ready');
  if (second.status !== 'ready') return;
  assert.equal(host.ready()?.domainId, 'alien-signal-relay');
  assert.equal(host.returnAt(landing.east, landing.north, landing.height).status, 'not-at-return',
    'the previous domain anchor cannot return from the new domain');
  const relay = second.info.return;
  assert.equal(host.returnAt(relay.east, relay.north, relay.height).status, 'candidate-return');
  const mounted = host.currentScene();
  assert.ok(mounted && !mounted.isDisposed());
  host.dispose(); host.dispose();
  assert.equal(host.getState(), 'disposed');
  assert.equal(host.ready(), undefined);
  assert.equal(host.returnAt(relay.east, relay.north, relay.height).status, 'disposed');
  assert.equal(mounted?.isDisposed(), true);
  assert.equal(mounted?.root.children.length, 0);
});
