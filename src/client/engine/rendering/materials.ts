/**
 * E07 rendering port: material family registry + static compile decisions.
 *
 * Reuses the renderer-independent batch planner / compile plan from engine-perf
 * for the DECISION ("instance" | "merge" | "passthrough"). The PlayCanvas part
 * is only applying it: StandardMaterial from a family cache, hardware
 * instancing for repeated prototypes, batching for merged static geometry —
 * never both on the same object (no double batching).
 */
import { StandardMaterial, type Application } from 'playcanvas';
import { batchKey, type BatchDescriptor } from '../../../../tools/voxel-tavern/town-blockout/engine-perf/rendering/batching';

export interface MaterialFamilySpec {
  id: string;
  /** Base colour in sRGB hex; converted with Color.linear() semantics by the host. */
  color: number;
  roughness: number;
  metalness: number;
  transparent?: boolean;
  unlit?: boolean;
}

/**
 * Shared material family cache. Materials are cloned before per-mesh edits
 * (Engine convention); this registry owns only the shared canonical instance.
 */
export class MaterialFamilyRegistry {
  private readonly materials = new Map<string, StandardMaterial>();
  constructor(private readonly app: Application) {}

  get(spec: MaterialFamilySpec): StandardMaterial {
    const existing = this.materials.get(spec.id);
    if (existing) return existing;
    const mat = new StandardMaterial();
    // useMetalness defaults false; enable only when metalness is meaningful.
    if (spec.metalness > 0) mat.useMetalness = true;
    mat.diffuse.set(
      ((spec.color >> 16) & 0xff) / 255,
      ((spec.color >> 8) & 0xff) / 255,
      (spec.color & 0xff) / 255,
    );
    mat.metalness = spec.metalness;
    mat.gloss = 1 - spec.roughness;
    if (spec.transparent) { mat.blendType = 2; mat.opacity = 0.5; }
    mat.update();
    this.materials.set(spec.id, mat);
    return mat;
  }

  clear(): void {
    for (const m of this.materials.values()) m.destroy();
    this.materials.clear();
  }
}

export type CompileDecision = 'instance' | 'merge' | 'passthrough';

/**
 * Decide how a static part should be compiled. Delegates the conservative
 * eligibility to engine-perf's pure planner, then maps asset kind:
 *  - repeated-static → instance (hardware instancing, one matrix buffer)
 *  - fixed-static → merge (only when the planner proves it safe)
 *  - everything else → passthrough (dynamic / transparent / custom shader / unknown)
 */
export function decideCompile(kind: string, descriptor: BatchDescriptor): CompileDecision {
  if (kind === 'dynamic-interactive' || kind === 'discrete-variant' || kind === 'continuous-visual' || kind === 'unresolved') {
    return 'passthrough';
  }
  const batch = batchKey(descriptor);
  if (!batch) return 'passthrough';
  return kind === 'repeated-static' ? 'instance' : 'merge';
}
