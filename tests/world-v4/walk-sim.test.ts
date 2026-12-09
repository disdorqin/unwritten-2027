/**
 * J-A01 unit tests: client-led local walk simulation (real viewer rules).
 *
 * Verifies the REAL physics constants and probe shape taken from the formal
 * viewer: 7.5/11.3 m/s, gravity 22, 1.255 m jump impulse, 0.43 m step rule,
 * 0.27 m capsule radius, 5-point probes against canonical sidecar colliders,
 * horizontal blocking, edge falling, camera mapping (X=E, Y=H, Z=-N), and
 * the input translation (keyboard held state + touch + look).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SupportIndex } from '../../src/client/engine/physics/support';
import {
  LocalWalkSim, applyWalkCamera, walkInputFrom, WALK_METRES_PER_SECOND,
  SPRINT_METRES_PER_SECOND, GRAVITY, JUMP_VELOCITY, STEP_HEIGHT, EYE_HEIGHT,
} from '../../src/client/engine/player/walk-sim';
import { KeyboardMouseSource } from 'playcanvas';
import type { PlayerInputState } from '../../src/client/engine/player/input';

const KEY = KeyboardMouseSource.keyCode;

function flatSupport(topH: number, west = 200, east = 300, south = 440, north = 500): SupportIndex {
  const support = new SupportIndex();
  support.insert({
    id: 'floor:1', canonicalId: 'pinewood:floor:1', topH, bottomH: topH - 0.1, walkable: true,
    footprint: { west, east, south, north },
  });
  return support;
}

const inputState = (over: Partial<PlayerInputState> = {}): PlayerInputState => ({
  mouse: [0, 0], leftStick: [0, 0], rightStick: [0, 0],
  keys: new Array<number>(43).fill(0), jump: 0, touchJump: false, active: true, ...over,
});

const keysWith = (codes: number[]): number[] => {
  const keys = new Array<number>(43).fill(0);
  for (const c of codes) keys[c] = 1;
  return keys;
};

const NO_INPUT = { forward: 0, right: 0, lookDx: 0, lookDy: 0, jumpPressed: false, sprintHeld: false };

test('J-A01 constants match the formal viewer rules', () => {
  assert.equal(WALK_METRES_PER_SECOND, 7.5);
  assert.equal(SPRINT_METRES_PER_SECOND, 11.3);
  assert.equal(GRAVITY, 22);
  assert.ok(Math.abs(JUMP_VELOCITY - Math.sqrt(2 * 22 * 1.255)) < 1e-9);
  assert.equal(STEP_HEIGHT, 0.43);
  assert.equal(EYE_HEIGHT, 1.6);
});

test('J-A01 walk: 7.5 m/s along facing; sprint 11.3 m/s', () => {
  const sim = new LocalWalkSim({ east: 240, north: 470, height: 5.6 }, flatSupport(5.6));
  // yaw = 0 faces north: moving forward changes N only.
  sim.update(1, { ...NO_INPUT, forward: 1 });
  assert.ok(Math.abs(sim.pose.east - 240) < 1e-6);
  assert.ok(Math.abs(sim.pose.north - 477.5) < 1e-3);
  // Sprint.
  const sim2 = new LocalWalkSim({ east: 240, north: 470, height: 5.6 }, flatSupport(5.6));
  sim2.update(1, { ...NO_INPUT, forward: 1, sprintHeld: true });
  assert.ok(Math.abs(sim2.pose.north - 481.3) < 1e-3);
});

test('J-A01 look: yaw follows -dx (wrapped), pitch clamped at +/-1.5', () => {
  const sim = new LocalWalkSim({ east: 240, north: 470, height: 5.6 }, flatSupport(5.6));
  sim.update(1, { ...NO_INPUT, lookDx: 100 });
  const wrapped = ((-0.2 % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  assert.ok(Math.abs(sim.pose.yaw - wrapped) < 1e-6);
  sim.update(1, { ...NO_INPUT, lookDy: 10000 });
  assert.equal(sim.pose.pitch, 1.5);
  sim.update(1, { ...NO_INPUT, lookDy: -100000 });
  assert.equal(sim.pose.pitch, -1.5);
});

test('J-A01 jump: 1.255 m hop with real gravity, lands back on support', () => {
  const sim = new LocalWalkSim({ east: 240, north: 470, height: 5.6 }, flatSupport(5.6));
  sim.update(0.016, { ...NO_INPUT, jumpPressed: true });
  assert.equal(sim.pose.grounded, false);
  let peak = 0;
  for (let i = 0; i < 400; i++) {
    sim.update(0.016, NO_INPUT);
    peak = Math.max(peak, sim.pose.height);
    if (sim.pose.grounded) break;
  }
  assert.ok(Math.abs(peak - 5.6 - 1.255) < 0.02, `peak=${peak - 5.6}`);
  assert.equal(sim.pose.grounded, true);
  assert.ok(Math.abs(sim.pose.height - 5.6) < 1e-6);
});

test('a stalled render frame cannot tunnel through the original jump floor or snap up to an overhead floor', () => {
  for (const upperFloor of [false, true]) {
    const support = flatSupport(5.6);
    if (upperFloor) support.insert({
      id: 'overhead', canonicalId: 'pinewood:overhead', topH: 7.2, bottomH: 7.1, walkable: true,
      footprint: { west: 200, east: 300, south: 440, north: 500 },
    });
    const sim = new LocalWalkSim({ east: 240, north: 470, height: 5.6 }, support);
    sim.update(0.34, { ...NO_INPUT, jumpPressed: true });
    assert.ok(sim.pose.height > 6.8 && !sim.pose.grounded);
    sim.update(0.9, NO_INPUT);
    assert.deepEqual(sim.pose, { east: 240, north: 470, height: 5.6, yaw: 0, pitch: 0, grounded: true });
  }
});

test('J-A01 steps: 0.43 m rise walks up; tall obstacle blocks the body', () => {
  // 0.4 m step up inside the probe allowance.
  const support = flatSupport(5.6);
  support.insert({
    id: 'floor:2', canonicalId: 'pinewood:floor:2', topH: 6.0, bottomH: 5.99, walkable: true,
    footprint: { west: 240, east: 300, south: 470, north: 500 },
  });
  const sim = new LocalWalkSim({ east: 241, north: 470, height: 5.6 }, support);
  sim.update(1, { ...NO_INPUT, forward: 1 });
  assert.ok(Math.abs(sim.pose.height - 6.0) < 1e-6, `h=${sim.pose.height}`);

  // A 0.6 m wall (blocker AABB 5.9..6.5) intersects the body: blocked.
  const support2 = flatSupport(5.6);
  support2.insert({
    id: 'wall:1', canonicalId: 'pinewood:wall:1', topH: 6.5, bottomH: 5.9, walkable: false,
    footprint: { west: 240, east: 300, south: 470, north: 500 },
  });
  const sim2 = new LocalWalkSim({ east: 241, north: 470, height: 5.6 }, support2);
  sim2.update(1, { ...NO_INPUT, forward: 1 });
  assert.ok(Math.abs(sim2.pose.north - 470) < 1e-6);
  assert.ok(sim2.blockedCount >= 1);
});

test('J-A01 unsupported cell: horizontal move blocked; support removal drops the player', () => {
  // Narrow floor: forward past the north edge is unsupported.
  const support = flatSupport(5.6, 200, 300, 440, 472);
  const sim = new LocalWalkSim({ east: 240, north: 470, height: 5.6 }, support);
  sim.update(1, { ...NO_INPUT, forward: 1 });
  assert.ok(Math.abs(sim.pose.north - 470) < 1e-6);
  // Streaming unloads the floor under the player: the sim falls (real gravity).
  assert.equal(support.remove('floor:1'), true);
  for (let i = 0; i < 40; i++) sim.update(0.016, NO_INPUT);
  assert.equal(sim.pose.grounded, false);
  assert.ok(sim.pose.height < 5.6);
});

test('J-A04 natural 1.8 m ledge drop reaches the lower canonical floor with air control', () => {
  const support = new SupportIndex();
  support.insert({
    id: 'upper:1', canonicalId: 'town-strip:upper', topH: 5.72, bottomH: 5.62, walkable: true,
    footprint: { west: 200, east: 202, south: 460, north: 480 },
  });
  support.insert({
    id: 'lower:1', canonicalId: 'town-ground:lower', topH: 3.92, bottomH: 3.82, walkable: true,
    // The real lower terrain continues beneath the raised strip; the player
    // still has to leave the upper footprint before gravity can reach it.
    footprint: { west: 200, east: 230, south: 460, north: 480 },
  });
  const sim = new LocalWalkSim({ east: 201, north: 470, height: 5.72 }, support);
  let sawAirborne = false;
  let movedWhileAirborne = false;
  let previousEast = sim.pose.east;
  for (let i = 0; i < 180; i++) {
    const before = sim.pose;
    const pose = sim.update(1 / 60, { ...NO_INPUT, right: 1 });
    if (!pose.grounded) {
      sawAirborne = true;
      movedWhileAirborne ||= pose.east > previousEast;
    }
    previousEast = pose.east;
    if (sawAirborne && pose.grounded && Math.abs(pose.height - 3.92) < 1e-4) break;
    // It must never snap from the upper floor to the lower one in one step.
    if (before.grounded && pose.grounded) assert.ok(pose.height >= 5.29);
  }
  assert.equal(sawAirborne, true, 'the ledge must start a gravity-driven fall');
  assert.equal(movedWhileAirborne, true, 'horizontal intent must remain active during the fall');
  assert.equal(sim.pose.grounded, true);
  assert.ok(Math.abs(sim.pose.height - 3.92) < 1e-4, `landed at ${sim.pose.height}`);
});

test('J-A04 support probes follow loaded geometry beyond the old E=655 clamp', () => {
  const support = new SupportIndex();
  support.insert({
    id: 'east-domain:1', canonicalId: 'sky-island:floor', topH: 8, bottomH: 7.9, walkable: true,
    footprint: { west: 655.2, east: 670, south: 470, north: 490 },
  });
  const sim = new LocalWalkSim({ east: 655, north: 480, height: 8 }, support);
  const pose = sim.update(0.1, { ...NO_INPUT, right: 1 });
  assert.ok(pose.east > 655.2, `expected movement into loaded support, got E=${pose.east}`);
  assert.equal(pose.grounded, true);
});

test('J-A04 deep unsupported drop stays blocked instead of becoming a fall/teleport', () => {
  const support = new SupportIndex();
  support.insert({
    id: 'upper:1', canonicalId: 'town-strip:upper', topH: 5.72, bottomH: 5.62, walkable: true,
    footprint: { west: 200, east: 202, south: 460, north: 480 },
  });
  support.insert({
    id: 'deep:1', canonicalId: 'deep-ground:floor', topH: 0, bottomH: -0.1, walkable: true,
    footprint: { west: 200, east: 230, south: 460, north: 480 },
  });
  const sim = new LocalWalkSim({ east: 201, north: 470, height: 5.72 }, support);
  for (let i = 0; i < 120; i++) sim.update(1 / 60, { ...NO_INPUT, right: 1 });
  assert.ok(sim.pose.east >= 201 && sim.pose.east <= 202.27, `stopped near supported ledge at E=${sim.pose.east}`);
  assert.equal(sim.pose.height, 5.72);
  assert.equal(sim.pose.grounded, true);
  assert.ok(sim.blockedCount > 0);
});

test('J-A01 camera: first-person ENH -> render frame (X=E, Y=H+eye, Z=-N) with -yaw', () => {
  const calls: Array<{ method: string; args: number[] }> = [];
  applyWalkCamera({
    setPosition: (...args: number[]) => { calls.push({ method: 'pos', args }); },
    setEulerAngles: (...args: number[]) => { calls.push({ method: 'rot', args }); },
  }, { east: 24, north: 47, height: 5.6, yaw: 1.2, pitch: 0.3, grounded: true }, 'first');
  const pos = calls.find(c => c.method === 'pos')!.args;
  assert.deepEqual(pos.map(v => Math.round(v * 1000) / 1000), [24, Math.round((5.6 + EYE_HEIGHT) * 1000) / 1000, -47]);
  const rot = calls.find(c => c.method === 'rot')!.args;
  assert.ok(Math.abs(rot[0] - 0.3 * 180 / Math.PI) < 1e-6);
  assert.ok(Math.abs(rot[1] - (-1.2 * 180 / Math.PI)) < 1e-6);
});

test('J-A01 input: keyboard held state + sprint + touch stick and jump', () => {
  const state = inputState({ keys: keysWith([KEY.W, KEY.SHIFT]) });
  let input = walkInputFrom(state, 0.016, KEY);
  assert.equal(input.forward, 1);
  assert.equal(input.sprintHeld, true);
  // Touch stick forward + jump button.
  const state2 = inputState({ leftStick: [0.5, -0.8], touchJump: true });
  input = walkInputFrom(state2, 0.016, KEY);
  assert.ok(Math.abs(input.forward + 0.8) < 1e-9);
  assert.ok(Math.abs(input.right - 0.5) < 1e-9);
  assert.equal(input.jumpPressed, true);
  // Keyboard delta accumulation semantics: W released clears forward.
  const state3 = inputState({ keys: keysWith([KEY.W]) });
  state3.keys[KEY.W] = 0;
  input = walkInputFrom(state3, 0.016, KEY);
  assert.equal(input.forward, 0);
});

test('J-A01 single motion owner: teleport only via server-accepted landings', () => {
  const sim = new LocalWalkSim({ east: 240, north: 470, height: 5.6 }, flatSupport(5.6));
  sim.teleport({ east: 10, north: 20, height: 5.5 });
  assert.ok(Math.abs(sim.pose.east - 10) < 1e-9);
  assert.equal(sim.pose.grounded, true);
});

test('centre-owned terrain uses its exact foot including jump landings; other authored steps still support the rim',()=>{
 const solve=(centre:true|undefined,deck=false,jump=false)=>{
  const ground=new SupportIndex();
  for(const [id,west,east] of [['left',-2,0],['right',0,2]] as const)ground.registerSurface({
   id,domainId:'mountain',centreFootOnly:centre,bounds:{west,east,south:-2,north:2,bottomH:3,topH:7},
   sample:(e,n)=>e>=west&&e<east&&n>=-2&&n<=2?{heightH:5+.5*e,normal:[-.5,0,1]}:null,
  });
  if(deck)ground.insert({id:'edge-step',canonicalId:'step',domainId:'mountain',footprint:{west:.19,east:.31,south:-1,north:1},topH:5.04,bottomH:4.94,walkable:true});
  const sim=new LocalWalkSim({east:-.04,north:0,height:4.98},ground);sim.setDomainId('mountain');
  sim.update(1/60,{...NO_INPUT,forward:1});
  if(jump){sim.update(1/60,{...NO_INPUT,jumpPressed:true});for(let i=0;i<400&&!sim.pose.grounded;i++)sim.update(1/60,NO_INPUT);assert(sim.pose.grounded);}
  return sim.pose.height;
 };
 assert(Math.abs(solve(true)-4.98)<1e-7);
 assert(Math.abs(solve(undefined)-5.115)<1e-7);
 assert.equal(solve(true,true),5.04);
 assert(Math.abs(solve(true,false,true)-4.98)<1e-7);
});

test('an out-of-bounds rim on centre-owned terrain does not create support in a gap',()=>{
 const s=new SupportIndex();s.registerSurface({id:'ridge-edge',domainId:'mountain',centreFootOnly:true,
  bounds:{west:.1,east:1,south:-1,north:1,bottomH:0,topH:5},sample:e=>e>=.1&&e<1?{heightH:5,normal:[0,0,1]}:null});
 const sim=new LocalWalkSim({east:0,north:0,height:5},s);sim.setDomainId('mountain');assert.equal(sim.update(1/60,NO_INPUT).grounded,false);
});
