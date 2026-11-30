import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture } from 'three';
import { createGoalBWeiyangMainRing } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-main-ring.ts';
import { createGoalBWeiyangCanonCabins } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-canon-cabins.ts';
import { GOAL_B_WEIYANG_WINDOW_SKY_URL, loadGoalBWeiyangWindowSky } from '../tools/voxel-tavern/town-blockout/goal-b-weiyang-window-sky.ts';

function worldAtPort(port: { east: number; north: number; yaw: number }, north: number) {
  const theta = port.yaw + Math.PI;
  return { east: port.east - Math.sin(theta) * north, north: port.north + Math.cos(theta) * north };
}

function worldAtLocal(port: { east: number; north: number; yaw: number }, east: number, north: number) {
  const theta = port.yaw + Math.PI;
  return {
    east: port.east + Math.cos(theta) * east - Math.sin(theta) * north,
    north: port.north + Math.sin(theta) * east + Math.cos(theta) * north,
  };
}

test('five canonical cabins mount on frozen ports with clear walk-in entries', () => {
  const ring = createGoalBWeiyangMainRing();
  const hostBefore = [...ring.group.children];
  const cabins = createGoalBWeiyangCanonCabins(ring);
  try {
    assert.deepEqual(cabins.cabins.map(cabin => cabin.id), ['docking', 'bridge', 'broadcast', 'captain', 'reactor']);
    assert.deepEqual(cabins.cabins.map(cabin => cabin.label), ['对接环', '舰桥', '广播室', '船长室', '轮机核心']);
    assert.equal(cabins.cabins.filter(cabin => cabin.source === 'legacy-orbital').length, 2);
    assert.equal(cabins.cabins.filter(cabin => cabin.source === 'goal-b-local-fixture').length, 3);

    for (const cabin of cabins.cabins) {
      const walkIn = worldAtPort(cabin.port, .9);
      assert.equal(cabins.floorHeightAt(walkIn.east, walkIn.north, cabin.id), cabin.port.height,
        `${cabin.id} has floor support at its assigned deck`);
      assert.equal(cabins.isWalkable(walkIn.east, walkIn.north, cabin.id), true, `${cabin.id} entry is walkable`);
      assert.equal(cabin.port.clearWidth, 2.28);
      assert.equal(cabin.port.clearHeight, 2.53);
      assert.ok(ring.group.getObjectByName(`goal-b-weiyang-cabin-${cabin.id}`));
    }
    assert.ok(ring.group.getObjectByName('broadcast-frequency-display'));
    assert.ok(ring.group.getObjectByName('reactor-disabled-core'));
    assert.ok(ring.group.getObjectByName('reactor-core-face-glow'));
    const coreFaceRail=ring.group.getObjectByName('reactor-core-face-rail');
    assert.ok(coreFaceRail);
    assert.deepEqual(coreFaceRail.userData,{visualOnly:true,interactionAuthority:false,powerAuthority:false});
    assert.equal(cabins.isWalkable(cabins.cabins[0]!.port.east, cabins.cabins[0]!.port.north, 'docking'), false,
      'the seam exactly at the door plane is not reported as a supported capsule center');

    const dockingDoor = cabins.cabins.find(cabin => cabin.id === 'docking')!.port;
    const dockingDoorCenter = worldAtLocal(dockingDoor, 0, 7.82);
    const dockingDoorApproach = worldAtLocal(dockingDoor, 0, 7.25);
    assert.equal(cabins.isWalkable(dockingDoorCenter.east, dockingDoorCenter.north, 'docking'), false,
      'the closed inner pressure door blocks the full capsule footprint');
    assert.equal(cabins.isWalkable(dockingDoorApproach.east, dockingDoorApproach.north, 'docking'), true,
      'the player can approach but not cross the closed inner door');
    const broadcastPort = cabins.cabins.find(cabin => cabin.id === 'broadcast')!.port;
    const broadcastConsole = worldAtLocal(broadcastPort, 0, 2.15);
    const broadcastSideAisle = worldAtLocal(broadcastPort, 1.5, 2.15);
    assert.equal(cabins.isWalkable(broadcastConsole.east, broadcastConsole.north, 'broadcast'), false,
      'broadcast radio console footprint blocks the capsule');
    assert.equal(cabins.isWalkable(broadcastSideAisle.east, broadcastSideAisle.north, 'broadcast'), true,
      'broadcast console keeps a supported side aisle');
    const reactorPort = cabins.cabins.find(cabin => cabin.id === 'reactor')!.port;
    const reactorCore = worldAtLocal(reactorPort, 0, 6.72);
    const reactorSideAisle = worldAtLocal(reactorPort, 2, 6.72);
    assert.equal(cabins.isWalkable(reactorCore.east, reactorCore.north, 'reactor'), false,
      'reactor shell footprint blocks the capsule');
    assert.equal(cabins.isWalkable(reactorSideAisle.east, reactorSideAisle.north, 'reactor'), true,
      'reactor shell leaves a walkable service aisle');
  } finally {
    cabins.dispose();
    cabins.dispose();
  }
  assert.deepEqual(ring.group.children, hostBefore, 'disposing the adapter preserves a caller-owned ring');
  ring.dispose();
});

test('closed docking door and local heavy fixtures keep sampled side-access routes', () => {
  const cabins = createGoalBWeiyangCanonCabins();
  const routes = [
    { id: 'docking' as const, depth: 8, goal: { east: 0, north: 1.15 } },
    { id: 'broadcast' as const, depth: 9, goal: { east: 1.5, north: 2.15 } },
    { id: 'reactor' as const, depth: 12, goal: { east: 2, north: 6.72 } },
  ];
  const step = .1;
  function reachable(id: typeof routes[number]['id'], depth: number, goal: { east: number; north: number }) {
    const port = cabins.cabins.find(cabin => cabin.id === id)!.port;
    const queue: [number, number][] = [[0, 9]];
    const visited = new Set(['0,9']);
    const directions: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const isClear = (ix: number, inorth: number) => {
      const world = worldAtLocal(port, ix * step, inorth * step);
      return cabins.isWalkable(world.east, world.north, id, .27);
    };
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const [ix, inorth] = queue[cursor]!;
      const east = ix * step;
      const north = inorth * step;
      if (Math.abs(east - goal.east) <= step && Math.abs(north - goal.north) <= step) return true;
      for (const [dx, dn] of directions) {
        const nextX = ix + dx;
        const nextNorth = inorth + dn;
        const key = `${nextX},${nextNorth}`;
        if (visited.has(key) || Math.abs(nextX * step) > 2.25 || nextNorth < 5 || nextNorth * step > depth - .25) continue;
        if (isClear(nextX, nextNorth)) {
          visited.add(key);
          queue.push([nextX, nextNorth]);
        }
      }
    }
    return false;
  }
  try {
    for (const route of routes) {
      assert.equal(reachable(route.id, route.depth, route.goal), true,
        `${route.id} retains a 10 cm sampled route from its entrance to its usable fixture area`);
    }
  } finally {
    cabins.dispose();
  }
});

test('local fixture cabins keep their visual status separate from authority and dispose safely', () => {
  const cabins = createGoalBWeiyangCanonCabins();
  const ring = cabins.group;
  assert.ok(ring.getObjectByName('goal-b-weiyang-docking-visual-fixture'));
  assert.ok(ring.getObjectByName('goal-b-weiyang-broadcast-visual-fixture'));
  assert.ok(ring.getObjectByName('goal-b-weiyang-reactor-visual-fixture'));
  assert.equal(ring.getObjectByName('broadcast-frequency-display')?.visible, true);
  assert.equal(ring.getObjectByName('reactor-disabled-core')?.visible, true);
  cabins.dispose();
  assert.equal(ring.parent, null);
  assert.equal(ring.getObjectByName('goal-b-weiyang-cabin-docking'), undefined);
});

test('canon cabin plate materials keep a subtle readable emissive lift without dynamic lights', () => {
  const cabins = createGoalBWeiyangCanonCabins();
  try {
    const materialOf = (name: string) => {
      const mesh = cabins.group.getObjectByName(name) as { material?: unknown } | undefined;
      return mesh?.material as { emissive?: { getHex(): number }; emissiveIntensity?: number } | undefined;
    };
    const hull = materialOf('broadcast-ceiling');
    const trim = materialOf('broadcast-entry-header');
    const dark = materialOf('broadcast-deck');
    assert.equal(hull?.emissive?.getHex(), 0x18252b);
    assert.equal(hull?.emissiveIntensity, .28);
    assert.equal(trim?.emissive?.getHex(), 0x241b0e);
    assert.equal(trim?.emissiveIntensity, .16);
    assert.equal(dark?.emissive?.getHex(), 0x0d151a);
    assert.equal(dark?.emissiveIntensity, .24);
    const core = materialOf('reactor-disabled-core');
    assert.equal(core?.emissive?.getHex(), 0x46a6a3,
      'localized core self-emission makes the reactor readable without global cabin lighting');
    assert.equal(core?.emissiveIntensity, .92);
    assert.equal(cabins.group.children.some(child => child.type.includes('Light')), false,
      'readability uses static material energy rather than per-room runtime lights');
  } finally {
    cabins.dispose();
  }
});

test('bridge panorama injection is visual-only and leaves the caller texture owned by its loader', () => {
  const sky = new DataTexture(new Uint8Array([20, 40, 80, 255, 20, 40, 80, 255]), 2, 1);
  let textureDisposed = false;
  sky.addEventListener('dispose', () => { textureDisposed = true; });
  const cabins = createGoalBWeiyangCanonCabins(undefined, sky as never);
  try {
    const window = cabins.group.getObjectByName('observation-window-night');
    const drawable = window as {
      type?: string;
      material?: unknown;
      geometry?: { boundingBox?: { max: { x: number; y: number }; min: { x: number; y: number } }; getAttribute(name: string): {
        count: number; getX(index: number): number; getY(index: number): number;
      } };
    } | undefined;
    assert.equal(drawable?.type, 'Mesh');
    const material = Array.isArray(drawable?.material) ? drawable.material[0] : drawable?.material;
    assert.equal((material as { isMeshBasicMaterial?: boolean } | undefined)?.isMeshBasicMaterial, true);
    assert.equal((material as { map?: unknown } | undefined)?.map, sky);
    assert.equal((material as { color?: { getHex(): number } } | undefined)?.color?.getHex(), 0xffffff);
    const uv = drawable?.geometry?.getAttribute('uv');
    assert.ok(uv);
    const verticalSpan = Math.max(...Array.from({ length: uv.count }, (_, index) => uv.getY(index))) -
      Math.min(...Array.from({ length: uv.count }, (_, index) => uv.getY(index)));
    const bounds = drawable?.geometry?.boundingBox;
    assert.ok(bounds);
    const expectedVerticalSpan = 2 / ((bounds.max.x - bounds.min.x) / (bounds.max.y - bounds.min.y));
    assert.ok(Math.abs(verticalSpan - expectedVerticalSpan) < 1e-6, '2:1 panorama is center-cropped vertically, not stretched');
  } finally {
    cabins.dispose();
  }
  assert.equal(textureDisposed, false, 'scene disposal does not dispose a caller-owned texture');
  sky.dispose();
  assert.equal(textureDisposed, true);
});

test('shared panorama loader uses the published asset URL and sRGB color space', async () => {
  const requested: string[] = [];
  const sky = new DataTexture(new Uint8Array([20, 40, 80, 255]), 1, 1);
  const loaded = await loadGoalBWeiyangWindowSky({
    loadAsync: async (url: string) => { requested.push(url); return sky; },
  } as never);
  assert.deepEqual(requested, [GOAL_B_WEIYANG_WINDOW_SKY_URL]);
  assert.equal(loaded.colorSpace, 'srgb');
  loaded.dispose();
});
