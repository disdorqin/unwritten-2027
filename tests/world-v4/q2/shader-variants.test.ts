import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bucketLights,
  buildVariantSignature,
  inventoryVariants,
  REQUIRED_SHADER_VERSION,
  type ShaderMaterialSpec,
} from '../../../src/client/engine/rendering/q2/shader-variants';

function spec(overrides: Partial<ShaderMaterialSpec> = {}): ShaderMaterialSpec {
  return {
    materialId: 'm1',
    pass: 'forward',
    alpha: 'opaque',
    lightCount: 2,
    shadows: false,
    clusteredLighting: true,
    vertexFeatures: [],
    textureSlots: [],
    ...overrides,
  };
}

test('Q2-02 light bucketing is finite-safe and bounded', () => {
  assert.equal(bucketLights(0), '0');
  assert.equal(bucketLights(1), '1');
  assert.equal(bucketLights(3), '4');
  assert.equal(bucketLights(200), '64+');
  assert.equal(bucketLights(Number.NaN), 'unknown');
  assert.equal(bucketLights(-1), 'unknown');
});

test('Q2-02 variant key ignores materialId and normalises feature/slot order', () => {
  const a = buildVariantSignature(spec({ materialId: 'a', vertexFeatures: ['skin', 'instancing'], textureSlots: ['b', 'a'] }));
  const b = buildVariantSignature(spec({ materialId: 'b', vertexFeatures: ['instancing', 'skin'], textureSlots: ['a', 'b'] }));
  assert.equal(a.key, b.key);
  assert.deepEqual(a.vertexFeatures, ['instancing', 'skin']);
  assert.equal(a.textureSignature, 'a,b');
});

test('Q2-02 inventory deduplicates shared programs and flags custom chunk contracts', () => {
  const inventory = inventoryVariants([
    spec({ materialId: 'oak' }),
    spec({ materialId: 'pine' }),
    spec({
      materialId: 'custom-no-wgsl',
      customChunks: true,
      shaderChunksVersion: REQUIRED_SHADER_VERSION,
      glslChunksDeclared: true,
      wgslChunksDeclared: false,
    }),
    spec({ materialId: 'wrong-version', customChunks: true, shaderChunksVersion: '2.20', glslChunksDeclared: true, wgslChunksDeclared: true }),
    spec({ materialId: 'bad-input', lightCount: Number.NaN }),
  ]);
  assert.equal(inventory.variants.length, 4);
  assert.equal(inventory.sharedProgramFamilies.length, 1);
  assert.deepEqual(inventory.sharedProgramFamilies[0].materialIds, ['oak', 'pine']);
  assert.deepEqual(inventory.missingWgsl, ['custom-no-wgsl']);
  assert.deepEqual(inventory.versionMismatches, ['wrong-version:2.20']);
  assert.ok(inventory.unknownInputs.some((item) => item.includes('bad-input')));
});

test('Q2-02 current and predicted share the same program and current takes priority', () => {
  const current = buildVariantSignature(spec({ materialId: 'a', workingSet: 'current' }));
  const predicted = buildVariantSignature(spec({ materialId: 'a', workingSet: 'predicted' }));
  assert.equal(current.key, predicted.key);
  const { variants } = inventoryVariants([spec({ workingSet: 'predicted' }), spec({ workingSet: 'current' })]);
  assert.equal(variants.length, 1);
  assert.equal(variants[0].workingSet, 'current');
  assert.equal(current.workingSet, 'current');
  assert.equal(predicted.workingSet, 'predicted');
});
