/**
 * Q2-02 offline shader variant inventory reporter.
 * Reads material specs JSON, prints a de-duplicated variant portfolio and the
 * staged warmup PLAN. It does NOT compile shaders and its output is not a real
 * compile/upload trace; that evidence must come from the AB host port on device.
 */
import { readFileSync } from 'node:fs';
import {
  inventoryVariants,
  type ShaderMaterialSpec,
} from '../../../../src/client/engine/rendering/q2/shader-variants';

function fail(message: string): never {
  throw new Error(message);
}

const paths = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (paths.length === 0) fail('usage: q2-02-shader-report.ts <materials.json> [more.json]');

const specs: ShaderMaterialSpec[] = [];
for (const path of paths) {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as ShaderMaterialSpec[] | { materials: ShaderMaterialSpec[] };
  const list = Array.isArray(parsed) ? parsed : parsed.materials;
  if (!Array.isArray(list)) fail(`invalid materials file: ${path}`);
  specs.push(...list);
}

const inventory = inventoryVariants(specs);
const lines = [
  'Q2-02 SHADER VARIANT INVENTORY (offline; NOT a real compile/upload trace)',
  `materials=${specs.length} uniqueVariants=${inventory.variants.length} sharedProgramFamilies=${inventory.sharedProgramFamilies.length}`,
  `missingWGSL=${inventory.missingWgsl.length} missingGLSL=${inventory.missingGlsl.length} versionMismatches=${inventory.versionMismatches.length} unknownInputs=${inventory.unknownInputs.length}`,
  '',
  'Variants:',
];
for (const variant of inventory.variants) {
  lines.push(`  ${variant.key} <- [${variant.sourceMaterialIds.join(', ')}]`);
}
for (const shared of inventory.sharedProgramFamilies) {
  lines.push(`SHARED ${shared.key} := ${shared.materialIds.join(', ')}`);
}
for (const id of inventory.missingWgsl) lines.push(`MISSING-WGSL ${id}`);
for (const id of inventory.missingGlsl) lines.push(`MISSING-GLSL ${id}`);
for (const mismatch of inventory.versionMismatches) lines.push(`VERSION-MISMATCH ${mismatch}`);
for (const unknown of inventory.unknownInputs) lines.push(`UNKNOWN ${unknown}`);
lines.push('');
lines.push('Warmup plan needs the AB host port (backend + first-hand link/submit evidence).');
lines.push('No WebGL2/WebGPU device trace, cold/hot first-turn or RTX4060/mobile gate here; external pending.');
process.stdout.write(`${lines.join('\n')}\n`);
