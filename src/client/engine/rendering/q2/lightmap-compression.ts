/**
 * Q2-04: lightmap/UV2/AO binding + mesh/KTX2 compression DECISIONS.
 *
 * Pure analysis of declared manifest facts (C/D offline bake output, texture
 * roles, decoder/tool availability). It imports no renderer and performs no
 * GPU work: the AB host applies these decisions with the pinned PlayCanvas
 * 2.24.3 API and supplies real pixel/first-load evidence on target devices.
 *
 * Reference contracts respected here:
 *  - 4.0 CD modular/offline-lighting spec: external lightmaps need an approved
 *    sidecar + TEXCOORD_1 (PC UV index 1); runtime lightmap is incompatible
 *    with normal batching; do not bake lighting into albedo or multiply AO
 *    globally (double lighting); never bake a lamp's OFF state into a lightmap.
 *  - 4.0 asset interface: shared textures dedupe by CONTENT hash; an HTTP cache
 *    hit is not GPU sharing; compression is measured, never forced.
 */

export type BindingDecision = 'bind' | 'hold' | 'reject';
export type TextureRole = 'color' | 'normal' | 'orm' | 'hdr-lightmap' | 'alpha' | 'pixel-art';
export type CompressionCodec = 'meshopt' | 'ktx2' | 'png';

export interface LightmapBindingInput {
  assetId: string;
  /** fixed-static / repeated-static / dynamic-interactive / discrete-variant ... */
  kind: string;
  /** 'external-sidecar' (approved offline bake) or 'runtime-bake'. */
  encoding: 'external-sidecar' | 'runtime-bake' | 'none';
  /** True when TEXCOORD_1 / PC UV index 1 exists and is non-overlapping. */
  uv2Present: boolean;
  lightmapUri?: string;
  /** True only when the lightmap sidecar passed the controller review gate. */
  sidecarApproved?: boolean;
  transparent?: boolean;
  skinned?: boolean;
  /** True when the asset is a member of a normal static batch group. */
  batched?: boolean;
  /** True when a lamp/switch OFF state or a fixed time of day was baked in. */
  bakedStateLocked?: boolean;
  /** True when dynamic lights/weather would re-light an already baked surface. */
  dynamicLightOverlap?: boolean;
}

export interface BindingResult {
  assetId: string;
  decision: BindingDecision;
  reasons: readonly string[];
  /** True when a dynamic object needs a contact shadow/approximate occlusion. */
  needsContactShadow: boolean;
}

export function decideLightmapBinding(input: LightmapBindingInput): BindingResult {
  const reasons: string[] = [];
  const dynamic = input.kind !== 'fixed-static' && input.kind !== 'repeated-static';
  let decision: BindingDecision = 'bind';

  if (input.encoding === 'none' || !input.lightmapUri) {
    return { assetId: input.assetId, decision: 'hold', reasons: ['no external lightmap bound (runtime/static lighting path kept)'], needsContactShadow: false };
  }
  if (input.encoding === 'runtime-bake') {
    decision = 'reject';
    reasons.push('runtime lightmap is incompatible with normal batching / per-frame bake; use offline bake only');
  }
  if (!input.uv2Present) {
    decision = 'reject';
    reasons.push('TEXCOORD_1 (PC UV index 1) missing; lightmap cannot be bound');
  }
  if (input.encoding === 'external-sidecar' && input.sidecarApproved !== true) {
    if (decision !== 'reject') decision = 'hold';
    reasons.push('external lightmap sidecar not controller-approved; binding deferred');
  }
  if (input.batched && input.encoding === 'external-sidecar') {
    if (decision !== 'reject') decision = 'hold';
    reasons.push('external per-object lightmap conflicts with static batch; split/atlas-merge before batching');
  }
  if (dynamic || input.skinned) {
    if (decision !== 'reject') decision = 'hold';
    reasons.push('dynamic/skinned asset cannot use a static lightmap; use AO/probe only');
  }
  if (input.transparent) {
    if (decision !== 'reject') decision = 'hold';
    reasons.push('transparent/translucent surface light transfer must stay dynamic');
  }
  if (input.bakedStateLocked) {
    decision = 'reject';
    reasons.push('lamp OFF state / fixed time of day baked into lightmap; re-bake neutral lighting');
  }
  if (input.dynamicLightOverlap) {
    if (decision !== 'reject') decision = 'hold';
    reasons.push('dynamic light/weather overlaps baked surface; verify no double lighting on device');
  }
  if (reasons.length === 0) reasons.push('approved external lightmap on non-batched static geometry with TEXCOORD_1');
  return {
    assetId: input.assetId,
    decision,
    reasons,
    needsContactShadow: Boolean(dynamic || input.skinned),
  };
}

export interface DoubleLightingInput {
  assetId: string;
  lightmapBound: boolean;
  /** Baked light copied into baseColor/albedo. */
  lightmapInAlbedo?: boolean;
  /** Lightmap bound into the AO slot as if it were AO. */
  lightmapAsAo?: boolean;
  /** AO multiplied over the full albedo at once. */
  globalAoMultiplier?: number;
}

export interface DoubleLightingResult {
  assetId: string;
  risky: boolean;
  reasons: readonly string[];
}

export function detectDoubleLighting(input: DoubleLightingInput): DoubleLightingResult {
  const reasons: string[] = [];
  if (!input.lightmapBound) {
    return { assetId: input.assetId, risky: false, reasons: ['no lightmap bound; no static-light double-add from this path'] };
  }
  if (input.lightmapInAlbedo) reasons.push('baked light found in albedo; keep lightmap out of baseColor');
  if (input.lightmapAsAo) reasons.push('lightmap bound as AO; AO is occlusion only, not illumination');
  if (Number.isFinite(input.globalAoMultiplier) && (input.globalAoMultiplier ?? 0) > 1) {
    reasons.push('global AO multiplier > 1 brightens albedo; avoid whole-image AO add');
  }
  return { assetId: input.assetId, risky: reasons.length > 0, reasons: reasons.length > 0 ? reasons : ['lightmap isolated from albedo/AO channels'] };
}

export interface DecoderAvailability {
  /** meshopt decoder module actually loaded and its version pinned in the manifest. */
  meshoptDecoderAvailable: boolean;
  meshoptVersionPinned?: boolean;
  /** KTX2/Basis transcoder + encoder tooling available and licence-checked. */
  ktx2ToolAvailable: boolean;
  /** True when the target device has a verified GPU decode path for this codec. */
  deviceDecodeVerified?: boolean;
}

export interface CompressionInput {
  assetId: string;
  role: TextureRole;
  availability: DecoderAvailability;
  /** Measured first-load benefit (ms / bytes) from a real device run, if any. */
  measuredBenefit?: boolean;
}

export interface CompressionResult {
  assetId: string;
  codec: CompressionCodec;
  reasons: readonly string[];
  /** No compression may proceed without first-hand evidence on the device. */
  externalPending: boolean;
}

export function decideCompression(input: CompressionInput): CompressionResult {
  const reasons: string[] = [];
  const { meshoptDecoderAvailable, meshoptVersionPinned, ktx2ToolAvailable, deviceDecodeVerified } = input.availability;

  if (input.role === 'pixel-art') {
    return {
      assetId: input.assetId,
      codec: 'png',
      reasons: ['pixel-art style requires nearest/mip strategy; no lossy transcode'],
      externalPending: false,
    };
  }

  if (meshoptDecoderAvailable && meshoptVersionPinned === true) {
    reasons.push('meshopt decoder loaded with pinned version; geometry path eligible');
    if (input.measuredBenefit === true && deviceDecodeVerified === true) {
      reasons.push('real device decode + first-load benefit measured');
      return { assetId: input.assetId, codec: 'meshopt', reasons, externalPending: false };
    }
    reasons.push('device decode / first-load benefit not yet measured; keep uncompressed fallback until measured');
    return { assetId: input.assetId, codec: 'png', reasons, externalPending: true };
  }
  if (meshoptDecoderAvailable) reasons.push('meshopt version not pinned; not eligible');
  else reasons.push('meshopt decoder unavailable');

  if (ktx2ToolAvailable && input.role !== 'hdr-lightmap') {
    reasons.push('KTX2 tooling available for non-HDR role');
    if (input.measuredBenefit === true && deviceDecodeVerified === true) {
      reasons.push('real device decode + first-load benefit measured');
      return { assetId: input.assetId, codec: 'ktx2', reasons, externalPending: false };
    }
    reasons.push('device decode / first-load benefit not yet measured; PNG fallback retained');
    return { assetId: input.assetId, codec: 'png', reasons, externalPending: true };
  }
  if (input.role === 'hdr-lightmap' && ktx2ToolAvailable) {
    reasons.push('HDR lightmap must not be unconditionally KTX2-compressed; compare with uncompressed first');
  } else if (!ktx2ToolAvailable) {
    reasons.push('KTX2 tooling unavailable');
  }
  reasons.push('PNG/uncompressed fallback');
  return { assetId: input.assetId, codec: 'png', reasons, externalPending: true };
}

export interface TextureEntry {
  textureId: string;
  /** Content hash of decoded bytes; null/unknown means it cannot be deduped. */
  contentHash: string | null;
  uri: string;
  bytes: number;
  /** True only when the runtime AssetRegistry/Texture actually shares the object. */
  registryShared?: boolean;
}

export interface TextureSharingResult {
  /** Texture IDs that share decoded content and may be counted once. */
  sharedGroups: readonly { contentHash: string; textureIds: readonly string[]; countedBytes: number }[];
  unresolved: readonly string[];
  /** Bytes counted once per physical texture, not per URI/HTTP hit. */
  totalCountedBytes: number;
  naiveSumBytes: number;
  savedBytesEstimate: number;
}

export function analyseTextureSharing(textures: readonly TextureEntry[]): TextureSharingResult {
  const byHash = new Map<string, TextureEntry[]>();
  const unresolved: string[] = [];
  let naiveSumBytes = 0;
  for (const entry of textures) {
    naiveSumBytes += Number.isFinite(entry.bytes) && entry.bytes > 0 ? entry.bytes : 0;
    if (!entry.contentHash || entry.registryShared === false) {
      unresolved.push(entry.textureId);
      continue;
    }
    const group = byHash.get(entry.contentHash) ?? [];
    group.push(entry);
    byHash.set(entry.contentHash, group);
  }
  const sharedGroups = [...byHash.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([contentHash, group]) => ({
      contentHash,
      textureIds: group.map((entry) => entry.textureId).sort(),
      countedBytes: Math.max(...group.map((entry) => (Number.isFinite(entry.bytes) && entry.bytes > 0 ? entry.bytes : 0))),
    }))
    .sort((left, right) => left.contentHash.localeCompare(right.contentHash));

  let totalCountedBytes = 0;
  const counted = new Set<string>();
  for (const entry of textures) {
    if (!entry.contentHash || entry.registryShared === false) {
      if (Number.isFinite(entry.bytes) && entry.bytes > 0) totalCountedBytes += entry.bytes;
      continue;
    }
    if (counted.has(entry.contentHash)) continue;
    counted.add(entry.contentHash);
    if (Number.isFinite(entry.bytes) && entry.bytes > 0) totalCountedBytes += entry.bytes;
  }
  return {
    sharedGroups,
    unresolved: unresolved.sort(),
    totalCountedBytes,
    naiveSumBytes,
    savedBytesEstimate: naiveSumBytes - totalCountedBytes,
  };
}

export interface LightmapBindingsReport {
  bindings: readonly BindingResult[];
  doubleLighting: readonly DoubleLightingResult[];
  compression: readonly CompressionResult[];
  textures: TextureSharingResult;
}

export function buildLightmapBindingsReport(input: {
  bindings?: readonly LightmapBindingInput[];
  doubleLighting?: readonly DoubleLightingInput[];
  compression?: readonly CompressionInput[];
  textures?: readonly TextureEntry[];
}): LightmapBindingsReport {
  return {
    bindings: (input.bindings ?? []).map(decideLightmapBinding),
    doubleLighting: (input.doubleLighting ?? []).map(detectDoubleLighting),
    compression: (input.compression ?? []).map(decideCompression),
    textures: analyseTextureSharing(input.textures ?? []),
  };
}

export function formatLightmapBindingsReport(report: LightmapBindingsReport): string {
  const lines = [
    'Q2-04 LIGHTMAP / UV2 / AO / COMPRESSION DECISIONS (offline; NOT a GPU or pixel-parity gate)',
    `bindings=${report.bindings.length} doubleLightingRisks=${report.doubleLighting.filter((item) => item.risky).length} compressionDecisions=${report.compression.length}`,
  ];
  for (const binding of report.bindings) {
    lines.push(`binding ${binding.assetId}: ${binding.decision} [${binding.reasons.join('; ')}] contactShadow=${binding.needsContactShadow}`);
  }
  for (const item of report.doubleLighting) {
    lines.push(`doubleLighting ${item.assetId}: risky=${item.risky} [${item.reasons.join('; ')}]`);
  }
  for (const item of report.compression) {
    lines.push(`compression ${item.assetId}: ${item.codec} externalPending=${item.externalPending} [${item.reasons.join('; ')}]`);
  }
  lines.push(`textures: sharedGroups=${report.textures.sharedGroups.length} unresolved=${report.textures.unresolved.length} naive=${report.textures.naiveSumBytes} counted=${report.textures.totalCountedBytes} savedEstimate=${report.textures.savedBytesEstimate}`);
  for (const group of report.textures.sharedGroups) {
    lines.push(`  shared ${group.contentHash} := ${group.textureIds.join(',')} countedBytes=${group.countedBytes}`);
  }
  lines.push('Real WebGL2/WebGPU pixel parity, cold/hot first-load, GPU decode and visual parity are external pending; no renderer work performed here.');
  return lines.join('\n');
}
