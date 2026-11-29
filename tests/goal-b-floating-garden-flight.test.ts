import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group } from 'three';
import { buildGoalBFloatingGardenScene } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-scene.ts';
import { createGoalBFloatingGardenFlight } from '../tools/voxel-tavern/town-blockout/goal-b-floating-garden-flight.ts';

const support = () => 45;
const open = () => false;
const loader = { loadAsync: async () => ({ scene: new Group() }) } as never;

async function buildScene() {
  return buildGoalBFloatingGardenScene({ supportAt: support, blocked: open, loader });
}

test('GB24 reuses snow-wing input with real room support and lands on a sampled surface', async () => {
  const scene = await buildScene();
  const flight = createGoalBFloatingGardenFlight({
    supportHeightAt: scene.supportHeightAt,
    landingHeightAt: scene.landingHeightAt,
    blocked: scene.blocked,
    contains: point => point.east >= 0 && point.east <= 512 && point.north >= 0 && point.north <= 512,
    sweep: (a,b,r,h) => {
      for(let i=1;i<=4;i++){
        const t=i/4;
        if(scene.blocked(a.east+(b.east-a.east)*t,a.north+(b.north-a.north)*t,a.height+(b.height-a.height)*t,r,h))return 'scene-collision';
      }
    },
    recoveryAt: () => ({ east: 80, north: 64, height: 45 }),
  });
  try {
    assert.equal(scene.supportHeightAt(250, 280), 72, 'the isle top is an actual independent landing surface');
    const dx = scene.islands.stair.end.east - scene.islands.stair.start.east;
    const dn = scene.islands.stair.end.north - scene.islands.stair.start.north;
    const stairPoint = { east: 223.24, north: 321.68 };
    const t = ((stairPoint.east - scene.islands.stair.start.east) * dx + (stairPoint.north - scene.islands.stair.start.north) * dn) /
      (dx * dx + dn * dn);
    const treadIndex = Math.floor(t * scene.islands.stair.treadCount);
    assert.equal(scene.supportHeightAt(stairPoint.east, stairPoint.north), 45 + scene.islands.stair.rise * (treadIndex + 1),
      'stairs expose a real step support without inventing terrain');
    assert.equal(scene.supportHeightAt(64, 64), 45, 'the injected ground remains the base support');
    assert.equal(scene.landingHeightAt(250, 280), 45, 'the glider uses canonical ground below the floating isle');
    const launch = {
      ...scene.islands.launch, speed: 15, claimed: true, drop: 27, pathClear: true,
    } as const;
    assert.equal(flight.launch({ ...launch, claimed: false }), false);
    assert.equal(flight.launch(launch), true);

    let state = flight.snapshot()!;
    for (let step = 0; step < 1_200 && state.phase !== 'landed'; step += 1) {
      state = flight.advance(1 / 60, {pitch:-.45})!;
    }
    assert.equal(state.phase, 'landed');
    assert.equal(state.recovered, false);
    assert.ok(Math.hypot(state.east-380,state.north-360)<3.5,'real scene glide reaches the certified landing apron');
    assert.ok(Math.abs(scene.supportHeightAt(state.east, state.north)! - state.height) <= .55,
      'touchdown must match the composed scene support callback');
  } finally {
    flight.dispose();
    scene.dispose();
  }
});

test('GB24 host boundary or obstacle interrupts gliding into verified safe recovery', async () => {
  const scene = await buildScene();
  const flight = createGoalBFloatingGardenFlight({
    supportHeightAt: scene.supportHeightAt,
    landingHeightAt: scene.landingHeightAt,
    blocked: open,
    contains: point => point.east <= 252,
    sweep: () => undefined,
    recoveryAt: (_from, reason) => reason === 'out-of-domain'
      ? { east: 80, north: 64, height: 45 }
      : undefined,
  });
  try {
    assert.equal(flight.launch({
      east: 250, north: 280, height: 72, heading: Math.PI / 2, speed: 15,
      claimed: true, drop: 27, pathClear: true,
    }), true);
    let state = flight.advance(.5)!;
    assert.equal(state.phase, 'landed');
    assert.equal(state.recovered, true);
    assert.equal(state.recoveryReason, 'out-of-domain');
    assert.deepEqual([state.east, state.north, state.height], [80, 64, 45]);
  } finally {
    flight.dispose();
    scene.dispose();
  }
  assert.throws(() => flight.snapshot(), /disposed/);
});
