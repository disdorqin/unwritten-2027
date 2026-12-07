/**
 * Q2-04 offline lightmap/compression decision reporter.
 * Reads declared manifest facts JSON and prints binding/compression DECISIONS.
 * It performs no GPU work; pixel parity and first-load evidence remain pending.
 */
import { readFileSync } from 'node:fs';
import {
  buildLightmapBindingsReport,
  formatLightmapBindingsReport,
  type LightmapBindingInput,
  type DoubleLightingInput,
  type CompressionInput,
  type TextureEntry,
} from '../../../../src/client/engine/rendering/q2/lightmap-compression';

interface ReportInput {
  bindings?: LightmapBindingInput[];
  doubleLighting?: DoubleLightingInput[];
  compression?: CompressionInput[];
  textures?: TextureEntry[];
}

function fail(message: string): never {
  throw new Error(message);
}

const paths = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (paths.length === 0) fail('usage: q2-04-lightmap-report.ts <decisions.json> [more.json]');

const merged: ReportInput = {};
for (const path of paths) {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as ReportInput;
  for (const key of ['bindings', 'doubleLighting', 'compression', 'textures'] as const) {
    if (Array.isArray(parsed[key])) {
      merged[key] = [...(merged[key] ?? []), ...parsed[key]] as never;
    }
  }
}
if (!merged.bindings && !merged.compression && !merged.textures) fail(`no decision arrays in: ${paths.join(', ')}`);
process.stdout.write(`${formatLightmapBindingsReport(buildLightmapBindingsReport(merged))}\n`);
