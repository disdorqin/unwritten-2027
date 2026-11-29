import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { buildGoalBSkyCityScene } from '../tools/voxel-tavern/town-blockout/goal-b-sky-city-scene.ts';
import { mountSkyCity } from '../tools/voxel-tavern/town-blockout/sky-city.ts';

test('GB06/07 candidate composes the surveyed Y750 host without changing production routing', () => {
  const candidate = buildGoalBSkyCityScene();
  try {
    assert.equal(candidate.scene.name, 'goal-b-sky-city-candidate');
    assert.deepEqual(candidate.scene.userData, {
      goalB: true, candidateOnly: true, domain: 'sky-city-Y750', authority: false,
    });
    assert.equal(candidate.site.origin.height, 750);
    assert.equal(candidate.scene.children.length, 0, 'the candidate starts hidden like the public ground view');
    candidate.update({ kind: 'summit' }, 0);
    assert.equal(candidate.host.tier(), 'silhouette');
    assert.equal(candidate.scene.children.length, 1);
    candidate.update({ kind: 'city' }, 1 / 60);
    assert.equal(candidate.host.tier(), 'full');
    assert.equal(candidate.scene.children[0]?.name, 'sky-city-site');
    const touchdown = candidate.site.toWorld({ x: -14, y: 0, z: 36 });
    assert.deepEqual(candidate.host.surfaceAt(touchdown.east, touchdown.north, 0, 750),
      { height: 750, kind: 'roof', slopeDegrees: 0, obstacleAhead: 0 });
    const next = candidate.host.step(touchdown, touchdown.east, touchdown.north);
    assert.deepEqual(next, touchdown);
    candidate.update({ kind: 'ground' }, 2 / 60);
    assert.equal(candidate.host.tier(), 'hidden');
    assert.equal(candidate.scene.children.length, 0);
  } finally {
    candidate.dispose(); candidate.dispose();
  }
  assert.equal(candidate.scene.children.length, 0);
  candidate.update({ kind: 'city' }, 1);
  assert.equal(candidate.scene.children.length, 0, 'disposed candidate cannot remount assets');
});

test('GB08 actual island movement reaches and returns from the observatory dome gallery', () => {
  const city=mountSkyCity(new Group());
  try{
    city.show('full');const model=city.footModel()!;
    const {stairCenter,stairRadius,stairStartAngle,bridgeEnd,upperY}=model.observatoryAccess;
    let foot={x:16,y:0,z:1};
    const walk=(x:number,z:number)=>{const from=foot,n=Math.max(1,Math.ceil(Math.hypot(x-from.x,z-from.z)/.08));for(let i=1;i<=n;i++){const next=model.step(foot,from.x+(x-from.x)*i/n,from.z+(z-from.z)*i/n);assert.ok(next,'blocked at '+JSON.stringify(foot));foot=next!;}};
    walk(16,-2.75);
    for(let i=0;i<25;i++){const angle=stairStartAngle+(i+.5)*Math.PI*2/25;walk(stairCenter.x+stairRadius*Math.cos(angle),stairCenter.z+stairRadius*Math.sin(angle));}
    walk(bridgeEnd.x,bridgeEnd.z);walk(18,-6);
    assert.ok(Math.abs(foot.y-upperY)<.01);
    walk(bridgeEnd.x,bridgeEnd.z);
    for(let i=24;i>=0;i--){const angle=stairStartAngle+(i+.5)*Math.PI*2/25;walk(stairCenter.x+stairRadius*Math.cos(angle),stairCenter.z+stairRadius*Math.sin(angle));}
    walk(16,-2.75);walk(16,1);assert.equal(foot.y,0);
    const tube=model.group.getObjectByName('sky-observatory-telescope-axis')!;
    model.dreamPresentation(true);model.update(4);assert.notEqual(tube.rotation.y,0);
    model.dreamPresentation(false);assert.equal(tube.rotation.y,0);assert.equal(tube.rotation.x,.62);
  }finally{city.dispose();}
});

test('GB12/13 expose the three fixed soul stations as walkable anchors without empty-city residents', () => {
  const city = mountSkyCity(new Group());
  try {
    city.show('full');
    const model = city.footModel()!;
    const anchors = model.soulAnchors.children;
    assert.deepEqual(anchors.map(anchor => [anchor.name, anchor.position.x, anchor.position.y, anchor.position.z]), [
      ['sky-soul-anchor-陈星垣', -31, 0, -19],
      ['sky-soul-anchor-罗望舒', -20, 0, 12],
      ['sky-soul-anchor-沈望云', 18, 0, -17],
    ]);
    for (const anchor of anchors) {
      assert.equal(model.floorAt(anchor.position.x, anchor.position.z), 0, `${anchor.name} has real island support`);
      assert.equal(model.obstructs(anchor.position.x, anchor.position.z, 0, .28), false,
        `${anchor.name} remains reachable in the shared physical city`);
    }
    const anchorMeshes: string[] = [];
    model.soulAnchors.traverse(object => { if ((object as { isMesh?: boolean }).isMesh) anchorMeshes.push(object.name); });
    assert.deepEqual(anchorMeshes, [], 'the persistent empty city has anchors, not resident models');

    const arrival = model.step({ x: -14, y: 0, z: 36.91666666666652 }, -14, 36);
    assert.ok(arrival, 'the first swept step from the deterministic glide touchdown reaches the island path');
    const queue = [arrival];
    const visited = new Set([`${arrival.x.toFixed(1)},${arrival.z.toFixed(1)}`]);
    const reached = new Set<string>();
    const directions = [[.5, 0], [-.5, 0], [0, .5], [0, -.5]] as const;
    for (let cursor = 0; cursor < queue.length && cursor < 50_000; cursor++) {
      const foot = queue[cursor]!;
      for (const anchor of anchors) {
        if (Math.hypot(foot.x - anchor.position.x, foot.z - anchor.position.z) < .36) reached.add(anchor.name);
      }
      if (reached.size === anchors.length) break;
      for (const [dx, dz] of directions) {
        const x = foot.x + dx, z = foot.z + dz;
        const key = `${x.toFixed(1)},${z.toFixed(1)}`;
        if (visited.has(key)) continue;
        const next = model.step(foot, x, z);
        if (!next) continue;
        visited.add(key);
        queue.push(next);
      }
    }
    assert.deepEqual([...reached].sort(), anchors.map(anchor => anchor.name).sort(),
      'each soul station is reachable from the actual city arrival foot via swept collision checks');
  } finally {
    city.dispose();
  }
});
