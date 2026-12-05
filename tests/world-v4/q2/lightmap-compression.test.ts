import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyseTextureSharing,
  decideCompression,
  decideLightmapBinding,
  detectDoubleLighting,
  type LightmapBindingInput,
} from '../../../src/client/engine/rendering/q2/lightmap-compression';

function binding(overrides: Partial<LightmapBindingInput> = {}): LightmapBindingInput {
  return {
    assetId: 'm1',
    kind: 'fixed-static',
    encoding: 'external-sidecar',
    uv2Present: true,
    lightmapUri: 'm1.lightmap.png',
    sidecarApproved: true,
    ...overrides,
  };
}

test('Q2-04 approved external lightmap binds only on non-batched static geometry', () => {
  const ok = decideLightmapBinding(binding());
  assert.equal(ok.decision, 'bind');
  assert.equal(ok.needsContactShadow, false);

  const batched = decideLightmapBinding(binding({ batched: true }));
  assert.equal(batched.decision, 'hold');
  assert.ok(batched.reasons.some((reason) => reason.includes('batch')));

  const runtime = decideLightmapBinding(binding({ encoding: 'runtime-bake' }));
  assert.equal(runtime.decision, 'reject');

  const dynamic = decideLightmapBinding(binding({ kind: 'dynamic-interactive' }));
  assert.equal(dynamic.decision, 'hold');
  assert.equal(dynamic.needsContactShadow, true);
});

test('Q2-04 missing UV2, unapproved sidecar and baked OFF state are rejected/held', () => {
  assert.equal(decideLightmapBinding(binding({ uv2Present: false })).decision, 'reject');
  assert.equal(decideLightmapBinding(binding({ sidecarApproved: false })).decision, 'hold');
  assert.equal(decideLightmapBinding(binding({ bakedStateLocked: true })).decision, 'reject');
  assert.equal(decideLightmapBinding(binding({ transparent: true })).decision, 'hold');
  assert.equal(decideLightmapBinding(binding({ encoding: 'none', lightmapUri: undefined })).decision, 'hold');
});

test('Q2-04 double lighting detection isolates baked light from albedo/AO', () => {
  assert.equal(detectDoubleLighting({ assetId: 'a', lightmapBound: false, lightmapInAlbedo: true }).risky, false);
  const risky = detectDoubleLighting({ assetId: 'b', lightmapBound: true, lightmapAsAo: true, globalAoMultiplier: 1.4 });
  assert.equal(risky.risky, true);
  assert.equal(risky.reasons.length, 2);
  assert.equal(detectDoubleLighting({ assetId: 'c', lightmapBound: true, globalAoMultiplier: 1 }).risky, false);
  assert.equal(detectDoubleLighting({ assetId: 'd', lightmapBound: true, globalAoMultiplier: Number.NaN }).risky, false);
});

test('Q2-04 compression requires pinned decoder + device measurement; pixel-art and HDR stay safe', () => {
  const unavailable = decideCompression({ assetId: 'a', role: 'color', availability: { meshoptDecoderAvailable: false, ktx2ToolAvailable: false } });
  assert.equal(unavailable.codec, 'png');
  assert.equal(unavailable.externalPending, true);

  const unmeasured = decideCompression({
    assetId: 'b', role: 'color',
    availability: { meshoptDecoderAvailable: true, meshoptVersionPinned: true, ktx2ToolAvailable: true },
  });
  assert.equal(unmeasured.codec, 'png', 'no real device measurement -> PNG fallback');
  assert.equal(unmeasured.externalPending, true);

  const measured = decideCompression({
    assetId: 'c', role: 'color', measuredBenefit: true,
    availability: { meshoptDecoderAvailable: true, meshoptVersionPinned: true, ktx2ToolAvailable: true, deviceDecodeVerified: true },
  });
  assert.equal(measured.codec, 'meshopt');

  const unpinned = decideCompression({
    assetId: 'd', role: 'color', measuredBenefit: true,
    availability: { meshoptDecoderAvailable: true, meshoptVersionPinned: false, ktx2ToolAvailable: true, deviceDecodeVerified: true },
  });
  assert.equal(unpinned.codec, 'ktx2', 'meshopt unpinned but KTX2 measured -> ktx2');

  const pixel = decideCompression({ assetId: 'e', role: 'pixel-art', availability: { meshoptDecoderAvailable: true, meshoptVersionPinned: true, ktx2ToolAvailable: true, deviceDecodeVerified: true }, measuredBenefit: true });
  assert.equal(pixel.codec, 'png');
  assert.equal(pixel.externalPending, false);

  const hdr = decideCompression({ assetId: 'f', role: 'hdr-lightmap', availability: { meshoptDecoderAvailable: false, ktx2ToolAvailable: true, deviceDecodeVerified: true }, measuredBenefit: true });
  assert.equal(hdr.codec, 'png', 'HDR lightmap not unconditionally compressed');
});

test('Q2-04 texture sharing dedupes by content hash only with registry sharing proven', () => {
  const result = analyseTextureSharing([
    { textureId: 'a', contentHash: 'h1', uri: 'a.png', bytes: 100, registryShared: true },
    { textureId: 'b', contentHash: 'h1', uri: 'b.png', bytes: 100, registryShared: true },
    { textureId: 'c', contentHash: 'h2', uri: 'c.png', bytes: 50, registryShared: false },
    { textureId: 'd', contentHash: null, uri: 'd.png', bytes: 30 },
  ]);
  assert.equal(result.sharedGroups.length, 1);
  assert.deepEqual(result.sharedGroups[0].textureIds, ['a', 'b']);
  assert.deepEqual(result.unresolved, ['c', 'd']);
  assert.equal(result.naiveSumBytes, 280);
  assert.equal(result.totalCountedBytes, 180);
  assert.equal(result.savedBytesEstimate, 100);
});
