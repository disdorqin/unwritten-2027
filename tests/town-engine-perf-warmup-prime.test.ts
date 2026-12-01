import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

import {
  MATERIAL_TEXTURE_SLOTS,
  collectSeamTextures,
  primeSeam,
  primeSeams,
  type WarmObjectLike,
  type WarmRendererLike,
} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/warmup-prime.ts';

function seamObject(children: unknown[]): WarmObjectLike {
  return {
    traverse(callback) {
      for (const child of children) callback(child);
    },
  };
}

function texture(name: string): Record<string, unknown> {
  return {name, isTexture: true};
}

function fakeRenderer(programsPerCompile = 2): WarmRendererLike & {
  uploaded: unknown[];
  compiled: unknown[];
  programs: unknown[];
} {
  const programs: unknown[] = [];
  const uploaded: unknown[] = [];
  const compiled: unknown[] = [];
  return {
    programs,
    uploaded,
    compiled,
    info: {programs, memory: {textures: 0}},
    compile(object) {
      compiled.push(object);
      for (let index = 0; index < programsPerCompile; index += 1) programs.push({});
    },
    initTexture(target) {
      uploaded.push(target);
    },
  };
}

describe('warmup prime: seam texture collection', () => {
  it('dedupes shared textures across meshes and materials', () => {
    const shared = texture('shared');
    const unique = texture('unique');
    const object = seamObject([
      {material: {map: shared, normalMap: unique}},
      {material: {map: shared}},
      {material: {emissiveMap: unique}},
    ]);
    const {textures, skipped} = collectSeamTextures(object);
    assert.equal(textures.length, 2);
    assert.equal(skipped, 0);
    assert.deepEqual(textures, [shared, unique]);
  });

  it('walks material arrays and ignores empty slots and null materials', () => {
    const first = texture('first');
    const second = texture('second');
    const object = seamObject([
      {material: [{map: first}, {roughnessMap: second}]},
      {material: null},
      {material: undefined},
      {notAMesh: true},
      {material: {map: null, lightMap: undefined}},
    ]);
    const {textures} = collectSeamTextures(object);
    assert.equal(textures.length, 2);
    assert.equal(MATERIAL_TEXTURE_SLOTS.includes('map' as never), true);
  });

  it('caps at maxTextures and counts the rest as skipped', () => {
    const object = seamObject([{material: {map: texture('a'), normalMap: texture('b'), aoMap: texture('c')}}]);
    const {textures, skipped} = collectSeamTextures(object, 2);
    assert.equal(textures.length, 2);
    assert.equal(skipped, 1);
  });
});

describe('warmup prime: priming a seam', () => {
  it('compiles programs and uploads each unique texture once', () => {
    const renderer = fakeRenderer(3);
    const shared = texture('atlas');
    const object = seamObject([
      {material: {map: shared}},
      {material: {map: shared, normalMap: texture('normal')}},
    ]);
    const stats = primeSeam(renderer, {id: 'plaza-wall', object}, {now: () => 0});
    assert.equal(renderer.compiled.length, 1);
    assert.equal(stats.compiledPrograms, 3);
    assert.equal(stats.textures, 2);
    assert.equal(stats.uploadedTextures, 2);
    assert.equal(renderer.uploaded.length, 2);
    assert.equal(stats.budgetExceeded, false);
  });

  it('stops uploading once the seam exceeds its budget and reports it', () => {
    let now = 0;
    const clock = () => {
      const current = now;
      now += 5;
      return current;
    };
    const renderer = fakeRenderer(1);
    const object = seamObject([
      {material: {map: texture('a')}},
      {material: {normalMap: texture('b')}},
      {material: {aoMap: texture('c')}},
    ]);
    // t0=0 start; checks at 5,10,15 -> budget 12 allows two uploads, third
    // check breaks before uploading.
    const stats = primeSeam(renderer, {id: 'crater-seam', object}, {now: clock, budgetMs: 12});
    assert.equal(stats.uploadedTextures, 2);
    assert.equal(renderer.uploaded.length, 2);
    assert.equal(stats.budgetExceeded, true);
    // The final `now()` (20) is the moment the break is measured, not the last
    // upload check (15); the seam reports wall time, not the budget boundary.
    assert.equal(stats.milliseconds, 20);
  });

  it('reports program growth from renderer.info and handles a missing info', () => {
    const renderer = fakeRenderer(4);
    const object = seamObject([{material: {map: texture('a')}}]);
    const stats = primeSeam(renderer, {id: 'grow', object}, {now: () => 0});
    assert.equal(stats.programsBefore, 0);
    assert.equal(stats.programsAfter, 4);
    assert.equal(stats.compiledPrograms, 4);

    const bare: WarmRendererLike = {compile() {}, initTexture() {}};
    const bareStats = primeSeam(bare, {id: 'bare', object}, {now: () => 0});
    assert.equal(bareStats.compiledPrograms, 0);
    assert.equal(bareStats.textures, 1);
  });

  it('primes a list of seams in order and keeps their ids', () => {
    const renderer = fakeRenderer(1);
    const one = seamObject([{material: {map: texture('a')}}]);
    const two = seamObject([{material: {map: texture('b')}}]);
    const stats = primeSeams(renderer, [
      {id: 'first', object: one},
      {id: 'second', object: two},
    ], {now: () => 0});
    assert.deepEqual(stats.map((entry) => entry.id), ['first', 'second']);
    assert.equal(renderer.uploaded.length, 2);
  });
});
