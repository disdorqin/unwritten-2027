import {Material} from 'three';

const defaultOnBeforeCompile = (Material.prototype as unknown as {onBeforeCompile?: unknown}).onBeforeCompile;

/**
 * Material rules shared by the audit and the compiler. Both must agree on what
 * counts as "custom shader behaviour", otherwise the audit promises a merge the
 * compiler then refuses (or worse, the compiler merges something the audit never
 * saw). Keeping the predicate in one place makes that impossible.
 */
export function isCustomShaderMaterial(material: Material): boolean {
  if (material.type === 'ShaderMaterial') return true;
  const record = material as unknown as Record<string, unknown>;
  if (record.perfCustomShader === true) return true;
  if (record.displacementMap !== undefined && record.displacementMap !== null) return true;
  const clipping = record.clippingPlanes;
  if (Array.isArray(clipping) && clipping.length > 0) return true;
  // The default hook is the shared no-op on Material.prototype. An own function
  // (or a subclass override) means the host injects shader code we cannot merge.
  return material.onBeforeCompile !== defaultOnBeforeCompile;
}

/** True when any material of the mesh needs its own shader program path. */
export function hasCustomShader(materials: readonly Material[]): boolean {
  return materials.some((material) => isCustomShaderMaterial(material));
}
