import test from 'node:test';
import assert from 'node:assert/strict';
import {ShaderWarmup, configureShaderDiagnostics, warmScene, type RendererLike} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/shader-warmup';

type Clock = {t: number};

function fakeClock(): {clock: Clock; now: () => number; yields: () => number; yieldSlice: () => Promise<void>} {
  const clock: Clock = {t: 0};
  let yields = 0;
  return {
    clock,
    now: () => clock.t,
    yields: () => yields,
    yieldSlice: async () => {
      yields += 1;
      clock.t += 1;
    },
  };
}

type Node = {material: unknown; children: Node[]};

function object(material: unknown = {}): Node {
  return {material, children: []};
}

/** A non-renderable container (an Object3D group), so only meshes are counted. */
function group(children: Node[] = []): Node {
  return {material: undefined, children};
}

function fakeRenderer(
  programs: Array<Record<string, unknown>> = [],
  options: {compileStep?: number; clock?: Clock} = {},
): RendererLike & {compiled: unknown[]} {
  const compiled: unknown[] = [];
  return {
    compiled,
    compile(target: unknown) {
      compiled.push(target);
      if (options.clock) options.clock.t += options.compileStep ?? 1;
    },
    info: {programs},
    debug: {checkShaderErrors: true},
    extensions: {has: (name: string) => name === 'KHR_parallel_shader_compile'},
  };
}

test('shader warmup: compiles every renderable object, including nested children', async () => {
  const scene = group([object(), group([object()]), object()]);
  const renderer = fakeRenderer();
  const stats = await new ShaderWarmup().prepare(renderer, scene, {});
  assert.equal(stats.ok, true);
  assert.equal(stats.compiledObjects, 3);
  assert.equal(renderer.compiled.length, 3);
  assert.equal(stats.materials, 3);
});

test('shader warmup: accepts an array of roots', async () => {
  const renderer = fakeRenderer();
  const stats = await new ShaderWarmup().prepare(renderer, [group([object()]), object()], {});
  assert.equal(stats.compiledObjects, 2);
});

test('shader warmup: slices the compile phase instead of running in one task', async () => {
  const {clock, now, yields, yieldSlice} = fakeClock();
  const renderer = fakeRenderer([], {compileStep: 1, clock});
  const scene = group(Array.from({length: 12}, () => object()));
  const stats = await new ShaderWarmup({budgetMs: 2, now, yieldSlice}).prepare(renderer, scene, {});
  assert.equal(stats.compiledObjects, 12);
  assert.ok(yields() >= 4, `expected several slices, saw ${yields()}`);
});

test('shader warmup: waits for non-blocking link readiness, then force-links every program', async () => {
  const {clock, now, yieldSlice} = fakeClock();
  const readyAfter = new Map<number, number>([[1, 2], [2, 1]]);
  const programs = [1, 2, 3].map((id) => {
    const state = {id, polls: 0, linked: 0};
    return {
      object: {
        id,
        isReady() {
          state.polls += 1;
          return state.polls > (readyAfter.get(id) ?? 0);
        },
        getAttributes() {
          state.linked += 1;
          clock.t += 3;
          return {};
        },
      },
      state,
    };
  });
  const renderer = fakeRenderer(programs.map((entry) => entry.object as unknown as Record<string, unknown>), {clock});
  const stats = await new ShaderWarmup({budgetMs: 1, pollIntervalMs: 1, now, yieldSlice}).prepare(renderer, group([object()]), {});
  assert.equal(stats.ok, true);
  assert.equal(stats.linkedPrograms, 3);
  assert.equal(stats.parallelShaderCompile, true);
  for (const entry of programs) assert.equal(entry.state.linked, 1, `program ${entry.state.id} was not force-linked`);
  assert.ok(stats.maxLinkMs >= 3);
});

test('shader warmup: forceLink=false only compiles', async () => {
  const {now, yieldSlice} = fakeClock();
  let linked = 0;
  const renderer = fakeRenderer([{getAttributes: () => { linked += 1; }}]);
  const stats = await new ShaderWarmup({forceLink: false, now, yieldSlice}).prepare(renderer, group([object()]), {});
  assert.equal(stats.compiledObjects, 1);
  assert.equal(stats.linkedPrograms, 0);
  assert.equal(linked, 0);
});

test('shader warmup: reports a link failure without throwing', async () => {
  const {now, yieldSlice} = fakeClock();
  const renderer = fakeRenderer([{getAttributes: () => { throw new Error('link failed'); }}]);
  const stats = await new ShaderWarmup({now, yieldSlice}).prepare(renderer, group([object()]), {});
  assert.equal(stats.ok, false);
  assert.equal(stats.error, 'link failed');
});

test('shader warmup: hard timeout stops the work and is reported', async () => {
  const {clock, now, yieldSlice} = fakeClock();
  const renderer = fakeRenderer([], {compileStep: 10, clock});
  const scene = group(Array.from({length: 10}, () => object()));
  const stats = await new ShaderWarmup({budgetMs: 1, timeoutMs: 25, now, yieldSlice}).prepare(renderer, scene, {});
  assert.equal(stats.timedOut, true);
  assert.ok(stats.compiledObjects < 10);
});

test('shader warmup: a second call while busy is rejected without touching the renderer', async () => {
  const renderer = fakeRenderer();
  const warmup = new ShaderWarmup({budgetMs: 0});
  const scene = group([object(), object(), object(), object()]);
  const first = warmup.prepare(renderer, scene, {});
  const second = await warmup.prepare(renderer, scene, {});
  assert.equal(second.ok, false);
  assert.match(second.error ?? '', /already running/);
  assert.equal((await first).ok, true);
});

test('shader warmup: diagnostics switch is idempotent', () => {
  const renderer = fakeRenderer();
  assert.equal(configureShaderDiagnostics(renderer, false), true);
  assert.equal(configureShaderDiagnostics(renderer, false), false);
  assert.equal(renderer.debug?.checkShaderErrors, false);
});

test('shader warmup: warmScene never throws on a broken renderer', async () => {
  const stats = await warmScene(undefined as unknown as RendererLike, group([object()]), {});
  assert.equal(stats.ok, false);
});
