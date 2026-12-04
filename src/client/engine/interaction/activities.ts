/**
 * E06 interaction port: binds activities to the existing authority.
 * Activities are never re-implemented here. The host registers the already
 * validated activity handlers; this module only provides a stable lookup by
 * semantic id and a trigger radius check. Gameplay truth stays authoritative.
 */
export interface ActivityBinding {
  /** Stable semantic id from the asset manifest (e.g. anchor 'use'). */
  semanticId: string;
  /** Authority action id sent to the existing server, never executed locally as truth. */
  actionId: string;
  /** Interaction radius in metres. */
  radius: number;
}

export interface ActivityEvent {
  semanticId: string;
  actionId: string;
  /** E/N/H of the interacting player at trigger time. */
  at: [number, number, number];
}

/**
 * Pure registry of interaction bindings. Does not own server calls; the host
 * maps actionId through the existing presence/protocol bridge.
 */
export class ActivityRegistry {
  private readonly bindings = new Map<string, ActivityBinding>();

  register(binding: ActivityBinding): void {
    if (!binding.semanticId || !binding.actionId || !(binding.radius > 0)) throw new RangeError('invalid activity binding');
    this.bindings.set(binding.semanticId, binding);
  }

  get(semanticId: string): ActivityBinding | undefined { return this.bindings.get(semanticId); }

  unregister(semanticId: string): boolean { return this.bindings.delete(semanticId); }
  clear(): void { this.bindings.clear(); }
}

/** Anchor positions supplied by the host from manifest anchors (E/N/H). */
export type AnchorPositions = Map<string, [number, number, number]>;

export function findInteractable(reg: ActivityRegistry, anchors: AnchorPositions, east: number, north: number, height: number): ActivityEvent | null {
  let best: ActivityEvent | null = null;
  let bestDist = Infinity;
  for (const [semanticId, pos] of anchors) {
    const binding = reg.get(semanticId);
    if (!binding) continue;
    const d = Math.hypot(pos[0] - east, pos[1] - north, pos[2] - height);
    if (d <= binding.radius && d < bestDist) {
      bestDist = d;
      best = { semanticId, actionId: binding.actionId, at: pos };
    }
  }
  return best;
}
