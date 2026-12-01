import test from 'node:test';
import assert from 'node:assert/strict';
import {ShaderDigest, classifyShaderSource} from '../tools/voxel-tavern/town-blockout/engine-perf/adapters/shader-digest';

const LAMBERT_VERTEX = [
  '#define LAMBERT',
  '#define USE_MAP',
  '#define USE_INSTANCING',
  '#define NUM_DIR_LIGHTS 1',
  'void main() { gl_Position = vec4(0.0); }',
].join('\n');

const LAMBERT_VERTEX_PLAIN = [
  '#define LAMBERT',
  '#define NUM_DIR_LIGHTS 1',
  'void main() { gl_Position = vec4(0.0); }',
].join('\n');

const STANDARD_FRAGMENT = [
  '#define STANDARD',
  '#define USE_MAP',
  '#define USE_VERTEX_COLORS',
  'void main() { gl_FragColor = vec4(1.0); }',
].join('\n');

const DEPTH_VERTEX = ['#define DEPTH', 'void main() { gl_Position = vec4(0.0); }'].join('\n');

type Stub = {
  shaderSource(shader: unknown, source: unknown): void;
};

function stub(calls: unknown[] = []): Stub {
  const proto: Stub = {
    shaderSource(_shader: unknown, source: unknown) {
      calls.push(source);
    },
  };
  return proto;
}

test('shader digest: classifies material markers, features and shader stage', () => {
  const vertex = classifyShaderSource(LAMBERT_VERTEX);
  assert.equal(vertex.shaderType, 'vertex');
  assert.equal(vertex.marker, 'LAMBERT');
  assert.deepEqual(vertex.features, ['NUM_DIR_LIGHTS', 'USE_INSTANCING', 'USE_MAP']);

  const fragment = classifyShaderSource(STANDARD_FRAGMENT);
  assert.equal(fragment.shaderType, 'fragment');
  assert.equal(fragment.marker, 'STANDARD');

  const depth = classifyShaderSource(DEPTH_VERTEX);
  assert.equal(depth.marker, 'DEPTH');
  assert.deepEqual(depth.features, []);

  assert.notEqual(vertex.signature, classifyShaderSource(LAMBERT_VERTEX_PLAIN).signature);
});

test('shader digest: aggregates distinct variants and keeps calling the original', () => {
  const calls: unknown[] = [];
  const proto = stub(calls);
  const digest = ShaderDigest.install(proto);
  assert.ok(digest);
  proto.shaderSource({}, LAMBERT_VERTEX);
  proto.shaderSource({}, LAMBERT_VERTEX);
  proto.shaderSource({}, STANDARD_FRAGMENT);
  proto.shaderSource({}, DEPTH_VERTEX);
  assert.equal(calls.length, 4, 'shaderSource is still called for every source');

  const snapshot = digest.read();
  assert.equal(snapshot.total, 4);
  assert.equal(snapshot.variants.length, 3);
  const lambert = snapshot.variants.find((variant) => variant.marker === 'LAMBERT');
  assert.equal(lambert?.count, 2);
  assert.ok((lambert?.bytes ?? 0) > 0);
});

test('shader digest: reset, uninstall and reinstall behave, and classification never throws', () => {
  const proto = stub();
  const digest = ShaderDigest.install(proto);
  assert.ok(digest);
  proto.shaderSource({}, LAMBERT_VERTEX);
  digest.reset();
  assert.equal(digest.read().total, 0);
  digest.uninstall();
  assert.equal(digest.installed, false);
  assert.equal(Object.keys(proto).includes('__townEnginePerfDigest'), false);

  assert.doesNotThrow(() => classifyShaderSource(undefined));
  assert.doesNotThrow(() => classifyShaderSource(42));
  assert.equal(classifyShaderSource(null).signature, 'unknown||');
});

test('shader digests retain the resolved point light array size', () => {
 const a=classifyShaderSource('uniform PointLight pointLights[ 8 ];');
 const b=classifyShaderSource('uniform PointLight pointLights[16];');
 assert.ok(a.features.includes('pointLights=8'));
 assert.ok(b.features.includes('pointLights=16'));
 assert.notEqual(a.signature,b.signature);
});
