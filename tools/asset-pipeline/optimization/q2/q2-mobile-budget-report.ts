/**
 * Q2 mobile budget report (asset self-check before hand-off).
 *
 * Reads an asset manifest JSON and reports, for every decided mobile tier, which assets or
 * scene facts exceed the budget from `createMobileBudget`. Q1/C run this before handing
 * assets to the renderer lane:
 *
 *   node --import tsx tools/asset-pipeline/optimization/q2/q2-mobile-budget-report.ts \
 *     tools/asset-pipeline/optimization/q2/q2-mobile-budget-report.example.json
 *
 * Manifest format (see the example next to this file):
 *   {
 *     "name": "optional label",
 *     "scene": {
 *       "particles": 1200,              // optional live particle count
 *       "particleEmitters": 18,         // optional emitter count
 *       "uploadBytesPerFrame": 900000,  // optional measured/declared upload bytes per frame
 *       "uploadsPerFrame": 12,          // optional upload calls per frame
 *       "cacheBytes": 20000000          // optional cache working-set bytes
 *     },
 *     "assets": [
 *       { "id": "tavern-atlas", "kind": "texture", "width": 2048, "height": 2048,
 *         "bytes": 1400000, "uploadBytesPerFrame": 524288 },
 *       { "id": "tavern-walls", "kind": "mesh", "bytes": 850000 }
 *     ]
 *   }
 *
 * Honest boundary: budgets are heuristic engineering limits, not OS VRAM and not phone
 * measurements (`untested-on-device`, `external-pending`). The reported stored bytes are
 * whatever the manifest declares; the byte budget is the module's worst-case estimate.
 * This tool performs no rendering, no GPU call and no browser work.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  createMobileBudget,
  type MobileBudget,
  type MobileBudgetOverrides,
  type MobileTier,
} from '../../../../src/client/engine/rendering/q2/mobile-tier';

export const REPORT_TIERS: readonly MobileTier[] = Object.freeze(['high', 'medium', 'low', 'unsupported']);

export type MobileAssetKind = 'texture' | 'mesh' | 'audio' | 'other';

export interface MobileAssetEntry {
  id: string;
  kind: MobileAssetKind;
  /** Required for textures. */
  width?: number;
  height?: number;
  /** Stored bytes (compressed when available). */
  bytes?: number;
  /** Declared cost when this asset is uploaded. */
  uploadBytesPerFrame?: number;
}

export interface MobileSceneFacts {
  particles?: number;
  particleEmitters?: number;
  uploadBytesPerFrame?: number;
  uploadsPerFrame?: number;
  cacheBytes?: number;
}

export interface MobileAssetBudgetManifest {
  name?: string;
  scene?: MobileSceneFacts;
  assets: MobileAssetEntry[];
}

export type MobileBudgetViolationCode =
  | 'texture-dimension'
  | 'texture-count'
  | 'texture-texels'
  | 'texture-bytes'
  | 'particle-count'
  | 'particle-emitters'
  | 'upload-bytes'
  | 'upload-count'
  | 'cache-bytes';

export interface MobileBudgetViolation {
  code: MobileBudgetViolationCode;
  tier: MobileTier;
  /** null for aggregate / scene-level violations. */
  assetId: string | null;
  actual: number;
  limit: number;
  message: string;
}

export interface MobileTierAssetReport {
  tier: MobileTier;
  budget: MobileBudget;
  textureCount: number;
  totalTexels: number;
  storedTextureBytes: number;
  bytesComplete: boolean;
  violations: MobileBudgetViolation[];
  ok: boolean;
}

export interface MobileBudgetReport {
  manifestName: string;
  assetCount: number;
  textureCount: number;
  tiers: MobileTierAssetReport[];
  estimateBoundary: string;
  notes: readonly string[];
}

export interface MobileBudgetReportOptions {
  tiers?: readonly MobileTier[];
  overrides?: MobileBudgetOverrides;
}

const KINDS: readonly MobileAssetKind[] = ['texture', 'mesh', 'audio', 'other'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new RangeError(`${name} must be a non-empty string`);
  return value;
}

function optionalNumber(value: unknown, name: string, integer = false): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative finite number`);
  }
  if (integer && !Number.isInteger(value)) throw new RangeError(`${name} must be an integer`);
  return value;
}

/**
 * Validates a raw JSON value into a manifest. Wrong shapes throw instead of being clamped;
 * a silently repaired manifest would hide the asset that broke the budget.
 */
export function parseMobileAssetManifest(input: unknown): MobileAssetBudgetManifest {
  if (!isRecord(input)) throw new TypeError('manifest must be a JSON object');
  const name = input.name === undefined ? undefined : requireString(input.name, 'manifest.name');
  const rawAssets = input.assets;
  if (!Array.isArray(rawAssets)) throw new TypeError('manifest.assets must be an array');
  const seen = new Set<string>();
  const assets: MobileAssetEntry[] = rawAssets.map((raw, index) => {
    if (!isRecord(raw)) throw new TypeError(`assets[${index}] must be an object`);
    const id = requireString(raw.id, `assets[${index}].id`);
    if (seen.has(id)) throw new RangeError(`duplicate asset id ${id}`);
    seen.add(id);
    const kind = raw.kind;
    if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) {
      throw new RangeError(`assets[${index}].kind must be one of ${KINDS.join(', ')}`);
    }
    const asset: MobileAssetEntry = { id, kind: kind as MobileAssetKind };
    if (kind === 'texture') {
      const width = optionalNumber(raw.width, `assets[${index}].width`, true);
      const height = optionalNumber(raw.height, `assets[${index}].height`, true);
      if (width === undefined || width < 1) throw new RangeError(`texture ${id} needs assets[].width >= 1`);
      if (height === undefined || height < 1) throw new RangeError(`texture ${id} needs assets[].height >= 1`);
      asset.width = width;
      asset.height = height;
    } else {
      if (raw.width !== undefined) optionalNumber(raw.width, `assets[${index}].width`, true);
      if (raw.height !== undefined) optionalNumber(raw.height, `assets[${index}].height`, true);
      asset.width = optionalNumber(raw.width, `assets[${index}].width`, true);
      asset.height = optionalNumber(raw.height, `assets[${index}].height`, true);
    }
    asset.bytes = optionalNumber(raw.bytes, `assets[${index}].bytes`);
    asset.uploadBytesPerFrame = optionalNumber(raw.uploadBytesPerFrame, `assets[${index}].uploadBytesPerFrame`);
    return asset;
  });

  let scene: MobileSceneFacts | undefined;
  if (input.scene !== undefined && input.scene !== null) {
    if (!isRecord(input.scene)) throw new TypeError('manifest.scene must be an object');
    scene = {
      particles: optionalNumber(input.scene.particles, 'scene.particles', true),
      particleEmitters: optionalNumber(input.scene.particleEmitters, 'scene.particleEmitters', true),
      uploadBytesPerFrame: optionalNumber(input.scene.uploadBytesPerFrame, 'scene.uploadBytesPerFrame'),
      uploadsPerFrame: optionalNumber(input.scene.uploadsPerFrame, 'scene.uploadsPerFrame', true),
      cacheBytes: optionalNumber(input.scene.cacheBytes, 'scene.cacheBytes'),
    };
  }

  return { name, scene, assets };
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${bytes} B`;
}

function shadowDescription(tier: MobileTier, budget: MobileBudget): string {
  if (!budget.shadows.enabled) return 'shadows off';
  return `shadows ${tier} (${budget.shadows.cascades} cascades @${budget.shadows.resolution}, every ${budget.shadows.updateEveryFrames} frame(s))`;
}

/** Builds the per-tier report. Pure; no file or console access. */
export function buildMobileBudgetReport(
  manifest: MobileAssetBudgetManifest,
  options: MobileBudgetReportOptions = {},
): MobileBudgetReport {
  if (manifest === null || typeof manifest !== 'object' || !Array.isArray(manifest.assets)) {
    throw new TypeError('manifest must be a parsed asset manifest');
  }
  const tiers = options.tiers ?? REPORT_TIERS;
  if (!Array.isArray(tiers) || tiers.length === 0) throw new RangeError('tiers must be a non-empty array');

  const textures = manifest.assets.filter((asset) => asset.kind === 'texture');
  const textureCount = textures.length;
  const totalTexels = textures.reduce((sum, asset) => sum + (asset.width ?? 0) * (asset.height ?? 0), 0);
  const bytesComplete = textures.every((asset) => asset.bytes !== undefined);
  const storedTextureBytes = textures.reduce((sum, asset) => sum + (asset.bytes ?? 0), 0);
  const scene = manifest.scene ?? {};
  const declaredUploadBytes = manifest.assets.reduce((sum, asset) => sum + (asset.uploadBytesPerFrame ?? 0), 0)
    + (scene.uploadBytesPerFrame ?? 0);
  const declaredUploads = scene.uploadsPerFrame
    ?? manifest.assets.filter((asset) => (asset.uploadBytesPerFrame ?? 0) > 0).length;

  const tierReports: MobileTierAssetReport[] = tiers.map((tier) => {
    const budget = createMobileBudget(tier, options.overrides ?? {});
    const violations: MobileBudgetViolation[] = [];
    const push = (
      code: MobileBudgetViolationCode,
      assetId: string | null,
      actual: number,
      limit: number,
      message: string,
    ): void => {
      violations.push({ code, tier, assetId, actual, limit, message });
    };

    for (const texture of textures) {
      const width = texture.width ?? 0;
      const height = texture.height ?? 0;
      if (width > budget.textures.maxDimension || height > budget.textures.maxDimension) {
        push(
          'texture-dimension', texture.id, Math.max(width, height), budget.textures.maxDimension,
          `${texture.id}: ${width}x${height} exceeds the ${budget.textures.maxDimension}px limit`,
        );
      }
    }
    if (textureCount > budget.textures.maxCount) {
      push('texture-count', null, textureCount, budget.textures.maxCount,
        `${textureCount} textures exceed the ${budget.textures.maxCount}-texture working set`);
    }
    if (totalTexels > budget.textures.maxTotalTexels) {
      push('texture-texels', null, totalTexels, budget.textures.maxTotalTexels,
        `${totalTexels} texels exceed the ${budget.textures.maxTotalTexels}-texel cap`);
    }
    if (bytesComplete && storedTextureBytes > budget.textures.estimatedBytes) {
      push('texture-bytes', null, storedTextureBytes, budget.textures.estimatedBytes,
        `stored texture bytes ${formatBytes(storedTextureBytes)} exceed the heuristic estimate ${formatBytes(budget.textures.estimatedBytes)}`);
    }
    if (scene.particles !== undefined && scene.particles > budget.particles.maxCount) {
      push('particle-count', null, scene.particles, budget.particles.maxCount,
        `${scene.particles} particles exceed the ${budget.particles.maxCount} cap`);
    }
    if (scene.particleEmitters !== undefined && scene.particleEmitters > budget.particles.maxEmitters) {
      push('particle-emitters', null, scene.particleEmitters, budget.particles.maxEmitters,
        `${scene.particleEmitters} emitters exceed the ${budget.particles.maxEmitters} cap`);
    }
    if (declaredUploadBytes > budget.upload.maxBytesPerFrame) {
      push('upload-bytes', null, declaredUploadBytes, budget.upload.maxBytesPerFrame,
        `${formatBytes(declaredUploadBytes)}/frame exceeds the ${formatBytes(budget.upload.maxBytesPerFrame)}/frame cap`);
    }
    if (declaredUploads > budget.upload.maxUploadsPerFrame) {
      push('upload-count', null, declaredUploads, budget.upload.maxUploadsPerFrame,
        `${declaredUploads} uploads/frame exceed the ${budget.upload.maxUploadsPerFrame} cap`);
    }
    if (scene.cacheBytes !== undefined && scene.cacheBytes > budget.cache.maxBytes) {
      push('cache-bytes', null, scene.cacheBytes, budget.cache.maxBytes,
        `${formatBytes(scene.cacheBytes)} cache exceeds the ${formatBytes(budget.cache.maxBytes)} cap`);
    }

    return {
      tier,
      budget,
      textureCount,
      totalTexels,
      storedTextureBytes,
      bytesComplete,
      violations,
      ok: violations.length === 0,
    };
  });

  return {
    manifestName: manifest.name ?? 'unnamed-manifest',
    assetCount: manifest.assets.length,
    textureCount,
    tiers: tierReports,
    estimateBoundary: 'budgets are heuristic limits from createMobileBudget, not OS VRAM and not device measurements',
    notes: [
      'untested-on-device: no phone was measured for these budgets or this report (external-pending)',
      'texture bytes are the manifest-declared stored bytes; the budget byte cap is an uncompressed RGBA8 + mip estimate',
      'unsupported tier intentionally reports zeroed limits so every asset shows its violation',
    ],
  };
}

/** Renders a deterministic, human-readable report. */
export function renderMobileBudgetReport(report: MobileBudgetReport): string {
  const lines: string[] = [];
  lines.push(`Q2 mobile budget report: ${report.manifestName}`);
  lines.push(`assets: ${report.assetCount} (${report.textureCount} textures)`);
  lines.push(`boundary: ${report.estimateBoundary}`);
  lines.push('');
  for (const tier of report.tiers) {
    const status = tier.ok ? 'OK' : `FAIL (${tier.violations.length} violation${tier.violations.length === 1 ? '' : 's'})`;
    lines.push(`[${tier.tier}] ${status}`);
    lines.push(
      `  budget: texture <=${tier.budget.textures.maxDimension}px / ${tier.budget.textures.maxCount} files`
      + ` / ${tier.budget.textures.maxTotalTexels} texels; ${shadowDescription(tier.tier, tier.budget)};`
      + ` particles ${tier.budget.particles.maxCount}/${tier.budget.particles.maxEmitters} emitters;`
      + ` lod bias ${tier.budget.lod.distanceScale};`
      + ` upload ${formatBytes(tier.budget.upload.maxBytesPerFrame)}/frame / ${tier.budget.upload.maxUploadsPerFrame} uploads;`
      + ` cache ${formatBytes(tier.budget.cache.maxBytes)}`,
    );
    lines.push(
      `  assets: ${tier.textureCount} textures / ${tier.totalTexels} texels / `
      + `${tier.bytesComplete ? formatBytes(tier.storedTextureBytes) : 'stored bytes incomplete'}`,
    );
    for (const violation of tier.violations) {
      lines.push(`  - [${violation.code}] ${violation.message}`);
    }
    lines.push('');
  }
  for (const note of report.notes) lines.push(`note: ${note}`);
  return `${lines.join('\n')}\n`;
}

function usage(): string {
  return [
    'usage: q2-mobile-budget-report.ts <manifest.json> [--tiers high,medium,low,unsupported] [--json] [--out <file>] [--strict]',
    '  --strict  exit 1 when any tier has a violation',
  ].join('\n');
}

function parseTiers(value: string): MobileTier[] {
  const tiers = value.split(',').map((part) => part.trim()).filter((part) => part.length > 0);
  if (tiers.length === 0) throw new RangeError('--tiers needs at least one tier');
  for (const tier of tiers) {
    if (!(REPORT_TIERS as readonly string[]).includes(tier)) throw new RangeError(`unknown tier ${tier}`);
  }
  return tiers as MobileTier[];
}

function isMainModule(): boolean {
  const entry = typeof process !== 'undefined' ? process.argv[1] : undefined;
  if (entry === undefined) return false;
  try {
    return pathToFileURL(entry).href === import.meta.url;
  } catch {
    return false;
  }
}

function main(argv: readonly string[]): number {
  const positional = argv.filter((arg) => !arg.startsWith('--'));
  const manifestPath = positional[0];
  if (manifestPath === undefined) {
    process.stderr.write(`${usage()}\n`);
    return 2;
  }
  const tierArgIndex = argv.indexOf('--tiers');
  const tiers = tierArgIndex >= 0 ? parseTiers(argv[tierArgIndex + 1] ?? '') : undefined;
  const outIndex = argv.indexOf('--out');
  const outPath = outIndex >= 0 ? argv[outIndex + 1] : undefined;
  const json = argv.includes('--json');
  const strict = argv.includes('--strict');

  const manifest = parseMobileAssetManifest(JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown);
  const report = buildMobileBudgetReport(manifest, { tiers });
  const text = json ? `${JSON.stringify(report, null, 2)}\n` : renderMobileBudgetReport(report);
  if (outPath !== undefined) writeFileSync(outPath, text, 'utf8');
  else process.stdout.write(text);
  return strict && report.tiers.some((tier) => !tier.ok) ? 1 : 0;
}

if (isMainModule()) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
